package app.financialtool;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

/**
 * Reads the text of a receipt photo with ML Kit's bundled Latin model. The model ships inside the
 * APK and runs on the device; the image is neither written to disk nor sent anywhere.
 */
@CapacitorPlugin(name = "ReceiptOcr")
public class ReceiptOcrPlugin extends Plugin {

    @PluginMethod
    public void recognize(PluginCall call) {
        String encoded = call.getString("image");
        Bitmap bitmap = decode(encoded);
        if (bitmap == null) {
            call.reject("The image could not be decoded.");
            return;
        }
        TextRecognizer recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        recognizer
            .process(InputImage.fromBitmap(bitmap, 0))
            .addOnSuccessListener(text -> {
                try {
                    call.resolve(toResult(text));
                } catch (RuntimeException e) {
                    call.reject("Text recognition failed.", e);
                }
            })
            .addOnFailureListener(e -> call.reject("Text recognition failed.", e))
            .addOnCompleteListener(task -> {
                recognizer.close();
                bitmap.recycle();
            });
    }

    static Bitmap decode(String encoded) {
        if (encoded == null || encoded.isEmpty()) return null;
        try {
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static JSObject toResult(Text text) {
        JSArray lines = new JSArray();
        for (Text.TextBlock block : text.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                lines.put(line.getText());
            }
        }
        JSObject result = new JSObject();
        result.put("lines", lines);
        return result;
    }
}
