package app.financialtool;

import java.io.IOException;
import java.net.URLEncoder;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Keeps the comdirect session alive without the WebView: the native counterpart of one sync
 * cycle in `comdirect-sync.ts` for the time after the user swiped the app away. It refreshes the
 * tokens when they are about to expire and makes one cheap API call so the bank sees activity.
 * It books nothing; the transactions are fetched when the app opens again. Keep the URLs, the
 * token form and the storage format in step with `comdirect-client.ts` and `phone-session.ts`.
 *
 * The tokens and the client credentials are read from, and written back to, the same keystore
 * entries the web layer uses. When the bank refuses the session the stored `sessionExpiresAt` is
 * set to now, so the web layer shows the sign-in notice at the next start. Nothing here logs a
 * token, a credential or a response body.
 */
class SessionRefresher {

    static final String TOKENS_KEY = "comdirect.token.session";
    static final String CREDENTIALS_KEY = "comdirect.credentials";
    private static final String TOKEN_URL = "https://api.comdirect.de/oauth/token";
    private static final String ACCOUNTS_URL = "https://api.comdirect.de/api/banking/clients/user/v2/accounts/balances";
    /** Refresh slightly early, like the web layer, so a token does not expire between check and request. */
    private static final long EXPIRY_SKEW_MS = 30_000;

    enum Result {
        /** The session is alive; check again after the normal interval. */
        OK,
        /** No connection or a bank outage: says nothing about the session, try again soon. */
        RETRY,
        /** The session is over (30 days, or the bank refused it); only a new TAN helps. */
        ENDED,
    }

    interface Store {
        String get(String key);

        void set(String key, String value);
    }

    static class Response {

        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    interface Http {
        /** Throws IOException when there is no connection. */
        Response post(String url, String form) throws IOException;

        Response get(String url, Map<String, String> headers) throws IOException;
    }

    interface Clock {
        long now();
    }

    private final Store store;
    private final Http http;
    private final Clock clock;
    private final String clientSessionId = UUID.randomUUID().toString().replace("-", "");
    private int counter = 0;
    private int missingCount = 0;
    /** The keystore also answers null after a read error, so one empty read is not proof that the login is gone. */
    private static final int MISSING_LIMIT = 3;

    SessionRefresher(Store store, Http http, Clock clock) {
        this.store = store;
        this.http = http;
        this.clock = clock;
    }

    Result tick() {
        JSONObject tokens;
        JSONObject credentials;
        try {
            String tokenText = store.get(TOKENS_KEY);
            String credentialText = store.get(CREDENTIALS_KEY);
            if (tokenText == null || credentialText == null) return missing();
            missingCount = 0;
            tokens = new JSONObject(tokenText);
            credentials = new JSONObject(credentialText);
        } catch (JSONException e) {
            return Result.ENDED;
        }
        long now = clock.now();
        long sessionEnd = tokens.optLong("sessionExpiresAt", Long.MAX_VALUE);
        if (now >= sessionEnd) return Result.ENDED;

        try {
            if (now >= tokens.optLong("expiresAt", 0) - EXPIRY_SKEW_MS) {
                Result refreshed = refresh(tokens, credentials, now);
                if (refreshed != Result.OK) return refreshed;
            }
            Map<String, String> headers = new HashMap<>();
            headers.put("Accept", "application/json");
            headers.put("Authorization", "Bearer " + tokens.getString("accessToken"));
            headers.put("Content-Type", "application/json");
            headers.put("x-http-request-info", requestInfo(now));
            Response response = http.get(ACCOUNTS_URL, headers);
            if (response.status == 401) return end(tokens, now);
            if (isTransient(response.status)) return Result.RETRY;
            return Result.OK;
        } catch (IOException e) {
            return Result.RETRY;
        } catch (JSONException e) {
            return end(tokens, now);
        }
    }

    private Result missing() {
        missingCount += 1;
        return missingCount >= MISSING_LIMIT ? Result.ENDED : Result.RETRY;
    }

    /** Swaps the refresh token for new tokens and stores them; updates `tokens` in place. */
    private Result refresh(JSONObject tokens, JSONObject credentials, long now) throws IOException, JSONException {
        String form =
            "client_id=" + encode(credentials.getString("clientId")) +
            "&client_secret=" + encode(credentials.getString("clientSecret")) +
            "&grant_type=refresh_token" +
            "&refresh_token=" + encode(tokens.getString("refreshToken"));
        Response response = http.post(TOKEN_URL, form);
        if (isTransient(response.status)) return Result.RETRY;
        if (response.status < 200 || response.status >= 300) return end(tokens, now);
        try {
            JSONObject json = new JSONObject(response.body);
            tokens.put("accessToken", json.getString("access_token"));
            tokens.put("refreshToken", json.getString("refresh_token"));
            tokens.put("expiresAt", now + json.getLong("expires_in") * 1000);
        } catch (JSONException e) {
            return end(tokens, now);
        }
        store.set(TOKENS_KEY, tokens.toString());
        return Result.OK;
    }

    /** Marks the session over in the stored tokens, where the web layer reads it as expired. */
    private Result end(JSONObject tokens, long now) {
        try {
            tokens.put("sessionExpiresAt", now);
            store.set(TOKENS_KEY, tokens.toString());
        } catch (JSONException ignored) {
            // The next tick sees the bank's refusal again.
        }
        return Result.ENDED;
    }

    private static boolean isTransient(int status) {
        return status == 429 || status >= 500;
    }

    private static String encode(String value) throws IOException {
        // The Charset overload needs Android 13; minSdk is 26.
        return URLEncoder.encode(value, "UTF-8");
    }

    private String requestInfo(long now) {
        counter = (counter + 1) % 1_000_000;
        String requestId = String.format(Locale.ROOT, "%09d", (now % 1000) * 1_000_000 + counter);
        return "{\"clientRequestId\":{\"sessionId\":\"" + clientSessionId + "\",\"requestId\":\"" + requestId + "\"}}";
    }
}
