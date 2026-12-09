package com.enquiries.sitedraw;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // App's own plugins must be registered before the bridge starts.
        registerPlugin(TofMeterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
