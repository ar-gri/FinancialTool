package app.financialtool;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

public class SessionRefresherTest {

    private static final long NOW = 1_000_000_000L;

    private final Map<String, String> data = new HashMap<>();
    private final List<String> calls = new ArrayList<>();
    private int tokenStatus = 200;
    private int accountsStatus = 200;
    private boolean offline = false;
    private long now = NOW;

    private final SessionRefresher.Http http = new SessionRefresher.Http() {
        @Override
        public SessionRefresher.Response post(String url, String form) throws IOException {
            if (offline) throw new IOException("offline");
            calls.add("POST " + url + " " + form);
            return new SessionRefresher.Response(
                tokenStatus,
                "{\"access_token\":\"a2\",\"refresh_token\":\"r2\",\"expires_in\":599}"
            );
        }

        @Override
        public SessionRefresher.Response get(String url, Map<String, String> headers) throws IOException {
            if (offline) throw new IOException("offline");
            calls.add("GET " + url + " " + headers.get("Authorization"));
            return new SessionRefresher.Response(accountsStatus, "{}");
        }
    };

    private final SessionRefresher.Store store = new SessionRefresher.Store() {
        @Override
        public String get(String key) {
            return data.get(key);
        }

        @Override
        public void set(String key, String value) {
            data.put(key, value);
        }
    };

    private SessionRefresher refresher() {
        return new SessionRefresher(store, http, () -> now);
    }

    private void tokens(long expiresAt, Long sessionEnd) throws Exception {
        JSONObject json = new JSONObject()
            .put("accessToken", "a1")
            .put("refreshToken", "r1")
            .put("expiresAt", expiresAt);
        if (sessionEnd != null) json.put("sessionExpiresAt", (long) sessionEnd);
        data.put(SessionRefresher.TOKENS_KEY, json.toString());
    }

    @Before
    public void setUp() {
        data.put(SessionRefresher.CREDENTIALS_KEY, "{\"clientId\":\"id\",\"clientSecret\":\"se cret\"}");
    }

    @Test
    public void callsTheApiWithoutRefreshingWhileTheTokenIsValid() throws Exception {
        tokens(NOW + 600_000, NOW + 100_000_000);
        assertEquals(SessionRefresher.Result.OK, refresher().tick());
        assertEquals(1, calls.size());
        assertTrue(calls.get(0).startsWith("GET https://api.comdirect.de/api/banking/clients/user/v2/accounts/balances Bearer a1"));
    }

    @Test
    public void refreshesAnExpiredTokenAndStoresTheNewOnesKeepingTheSessionEnd() throws Exception {
        tokens(NOW - 1, NOW + 100_000_000);
        assertEquals(SessionRefresher.Result.OK, refresher().tick());
        assertTrue(calls.get(0).contains("grant_type=refresh_token"));
        assertTrue(calls.get(0).contains("client_secret=se+cret"));
        assertTrue(calls.get(0).contains("refresh_token=r1"));
        assertTrue(calls.get(1).endsWith("Bearer a2"));
        JSONObject stored = new JSONObject(data.get(SessionRefresher.TOKENS_KEY));
        assertEquals("a2", stored.getString("accessToken"));
        assertEquals("r2", stored.getString("refreshToken"));
        assertEquals(NOW + 599_000, stored.getLong("expiresAt"));
        assertEquals(NOW + 100_000_000, stored.getLong("sessionExpiresAt"));
    }

    @Test
    public void endsAfterThirtyDaysWithoutCallingTheBank() throws Exception {
        tokens(NOW + 600_000, NOW);
        assertEquals(SessionRefresher.Result.ENDED, refresher().tick());
        assertTrue(calls.isEmpty());
    }

    @Test
    public void marksTheSessionOverWhenTheBankRefusesTheRefresh() throws Exception {
        tokens(NOW - 1, NOW + 100_000_000);
        tokenStatus = 400;
        assertEquals(SessionRefresher.Result.ENDED, refresher().tick());
        assertEquals(NOW, new JSONObject(data.get(SessionRefresher.TOKENS_KEY)).getLong("sessionExpiresAt"));
    }

    @Test
    public void marksTheSessionOverOnAnUnauthorizedApiCall() throws Exception {
        tokens(NOW + 600_000, NOW + 100_000_000);
        accountsStatus = 401;
        assertEquals(SessionRefresher.Result.ENDED, refresher().tick());
        assertEquals(NOW, new JSONObject(data.get(SessionRefresher.TOKENS_KEY)).getLong("sessionExpiresAt"));
    }

    @Test
    public void retriesWithoutChangingTheTokensWhenOfflineOrTheBankIsDown() throws Exception {
        tokens(NOW - 1, NOW + 100_000_000);
        String before = data.get(SessionRefresher.TOKENS_KEY);
        offline = true;
        assertEquals(SessionRefresher.Result.RETRY, refresher().tick());
        offline = false;
        tokenStatus = 503;
        assertEquals(SessionRefresher.Result.RETRY, refresher().tick());
        assertEquals(before, data.get(SessionRefresher.TOKENS_KEY));
    }

    @Test
    public void endsOnlyAfterRepeatedEmptyReads() {
        SessionRefresher refresher = refresher();
        assertEquals(SessionRefresher.Result.RETRY, refresher.tick());
        assertEquals(SessionRefresher.Result.RETRY, refresher.tick());
        assertEquals(SessionRefresher.Result.ENDED, refresher.tick());
        assertNull(data.get(SessionRefresher.TOKENS_KEY));
    }
}
