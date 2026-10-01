package id.rsjpd.smartlaundry;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RfidReaderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
