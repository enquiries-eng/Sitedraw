package com.enquiries.sitedraw;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.util.Size;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Measures a distance with the phone's time-of-flight (ToF) depth sensor, where the phone
 * offers it to apps as a DEPTH16 camera. Opens a full-screen view with a crosshair and returns
 * the distance in millimetres to whatever is under it.
 */
@CapacitorPlugin(
    name = "TofMeter",
    permissions = { @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera") }
)
public class TofMeterPlugin extends Plugin {

    /** Id of a rear camera that outputs depth images, or null if the phone has none for apps. */
    public static String findDepthCamera(Context context) {
        try {
            CameraManager manager = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            String fallback = null;
            for (String id : manager.getCameraIdList()) {
                CameraCharacteristics c = manager.getCameraCharacteristics(id);
                int[] caps = c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
                boolean depth = false;
                if (caps != null) for (int cap : caps) if (cap == CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT) depth = true;
                if (!depth) continue;
                StreamConfigurationMap map = c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if (map == null) continue;
                Size[] sizes = map.getOutputSizes(ImageFormat.DEPTH16);
                if (sizes == null || sizes.length == 0) continue;
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_BACK) return id;
                if (fallback == null && (facing == null || facing != CameraCharacteristics.LENS_FACING_FRONT)) fallback = id;
            }
            return fallback;
        } catch (Exception e) {
            return null;
        }
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", findDepthCamera(getContext()) != null);
        call.resolve(result);
    }

    @PluginMethod
    public void measure(PluginCall call) {
        if (findDepthCamera(getContext()) == null) {
            call.reject("This phone doesn't let apps use its depth sensor.");
            return;
        }
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionResult");
            return;
        }
        start(call);
    }

    @PermissionCallback
    private void cameraPermissionResult(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) start(call);
        else call.reject("Camera permission is needed to use the depth sensor.");
    }

    private void start(PluginCall call) {
        Intent intent = new Intent(getContext(), TofActivity.class);
        startActivityForResult(call, intent, "measureResult");
    }

    @ActivityCallback
    private void measureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null && data.getIntExtra("mm", 0) > 0) {
            out.put("mm", data.getIntExtra("mm", 0));
        } else {
            out.put("cancelled", true);
            if (data != null && data.getStringExtra("error") != null) out.put("error", data.getStringExtra("error"));
        }
        call.resolve(out);
    }
}
