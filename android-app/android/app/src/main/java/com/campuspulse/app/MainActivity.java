package com.campuspulse.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private ValueCallback<Uri[]> filePathCallback;
    private Uri pendingCameraOutputUri;
    private PermissionRequest pendingWebPermissionRequest;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;

    private final ActivityResultLauncher<Intent> fileChooserLauncher = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(),
        result -> {
            if (filePathCallback == null) {
                pendingCameraOutputUri = null;
                return;
            }
            Uri[] results = null;
            if (result.getResultCode() == Activity.RESULT_OK) {
                Intent data = result.getData();
                if (data != null) {
                    ClipData clipData = data.getClipData();
                    if (clipData != null && clipData.getItemCount() > 0) {
                        results = new Uri[clipData.getItemCount()];
                        for (int i = 0; i < clipData.getItemCount(); i++) {
                            results[i] = clipData.getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[] { data.getData() };
                    }
                }
                if (results == null && pendingCameraOutputUri != null) {
                    results = new Uri[] { pendingCameraOutputUri };
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            pendingCameraOutputUri = null;
        }
    );

    private final ActivityResultLauncher<String[]> webPermissionLauncher = registerForActivityResult(
        new ActivityResultContracts.RequestMultiplePermissions(),
        grantResults -> {
            if (pendingWebPermissionRequest != null) {
                PermissionRequest request = pendingWebPermissionRequest;
                pendingWebPermissionRequest = null;

                List<String> grantedResources = new ArrayList<>();
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        if (hasPermission(Manifest.permission.CAMERA)) {
                            grantedResources.add(res);
                        }
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
                            grantedResources.add(res);
                        }
                    } else {
                        grantedResources.add(res);
                    }
                }

                runOnUiThread(() -> {
                    if (!grantedResources.isEmpty()) {
                        request.grant(grantedResources.toArray(new String[0]));
                    } else {
                        request.deny();
                    }
                });
            }

            if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                GeolocationPermissions.Callback geoCb = pendingGeoCallback;
                String origin = pendingGeoOrigin;
                pendingGeoCallback = null;
                pendingGeoOrigin = null;
                boolean granted = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                    || hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION);
                runOnUiThread(() -> geoCb.invoke(origin, granted, false));
            }
        }
    );

    private final ActivityResultLauncher<String[]> startupPermissionLauncher = registerForActivityResult(
        new ActivityResultContracts.RequestMultiplePermissions(),
        result -> {
            // Startup permissions handled
        }
    );

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setGeolocationEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);

            webView.setWebChromeClient(
                new BridgeWebChromeClient(this.bridge) {
                    @Override
                    public boolean onShowFileChooser(
                        WebView view,
                        ValueCallback<Uri[]> callback,
                        FileChooserParams fileChooserParams
                    ) {
                        if (filePathCallback != null) {
                            filePathCallback.onReceiveValue(null);
                            filePathCallback = null;
                        }
                        filePathCallback = callback;
                        pendingCameraOutputUri = null;

                        String[] acceptTypes = fileChooserParams != null
                            ? fileChooserParams.getAcceptTypes()
                            : new String[0];
                        boolean allowMultiple = fileChooserParams != null
                            && fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;

                        Intent contentIntent = new Intent(Intent.ACTION_GET_CONTENT);
                        contentIntent.addCategory(Intent.CATEGORY_OPENABLE);
                        contentIntent.setType("*/*");

                        List<String> mimeTypes = new ArrayList<>();
                        if (acceptTypes != null) {
                            for (String t : acceptTypes) {
                                if (t != null && !t.trim().isEmpty()) {
                                    for (String part : t.split(",")) {
                                        String cleaned = part.trim();
                                        if (!cleaned.isEmpty() && !mimeTypes.contains(cleaned)) {
                                            mimeTypes.add(cleaned);
                                        }
                                    }
                                }
                            }
                        }
                        if (mimeTypes.isEmpty()) {
                            mimeTypes.add("image/*");
                            mimeTypes.add("video/*");
                        }
                        contentIntent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toArray(new String[0]));
                        if (allowMultiple) {
                            contentIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                        }

                        Intent chooserIntent = Intent.createChooser(contentIntent, "Select Evidence");
                        if (hasPermission(Manifest.permission.CAMERA)) {
                            Intent cameraIntent = createImageCaptureIntent();
                            if (cameraIntent != null) {
                                chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { cameraIntent });
                            }
                        }

                        try {
                            fileChooserLauncher.launch(chooserIntent);
                            return true;
                        } catch (ActivityNotFoundException ex) {
                            if (filePathCallback != null) {
                                filePathCallback.onReceiveValue(null);
                                filePathCallback = null;
                            }
                            pendingCameraOutputUri = null;
                            return false;
                        }
                    }

                    @Override
                    public void onPermissionRequest(final PermissionRequest request) {
                        List<String> missing = new ArrayList<>();
                        List<String> resources = Arrays.asList(request.getResources());

                        if (resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                            && !hasPermission(Manifest.permission.CAMERA)) {
                            missing.add(Manifest.permission.CAMERA);
                        }
                        if (resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                            && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                            missing.add(Manifest.permission.RECORD_AUDIO);
                        }

                        if (missing.isEmpty()) {
                            runOnUiThread(() -> request.grant(request.getResources()));
                        } else {
                            if (pendingWebPermissionRequest != null) {
                                pendingWebPermissionRequest.deny();
                            }
                            pendingWebPermissionRequest = request;
                            webPermissionLauncher.launch(missing.toArray(new String[0]));
                        }
                    }

                    @Override
                    public void onGeolocationPermissionsShowPrompt(
                        String origin,
                        GeolocationPermissions.Callback callback
                    ) {
                        if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                            || hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                            runOnUiThread(() -> callback.invoke(origin, true, false));
                        } else {
                            pendingGeoOrigin = origin;
                            pendingGeoCallback = callback;
                            webPermissionLauncher.launch(
                                new String[] {
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION,
                                }
                            );
                        }
                    }
                }
            );
        }

        requestStartupPermissions();
    }

    private boolean hasPermission(String permission) {
        return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestStartupPermissions() {
        List<String> needed = new ArrayList<>();
        String[] basePerms = {
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        };
        for (String perm : basePerms) {
            if (!hasPermission(perm)) {
                needed.add(perm);
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (!hasPermission(Manifest.permission.READ_MEDIA_IMAGES)) {
                needed.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
            if (!hasPermission(Manifest.permission.READ_MEDIA_VIDEO)) {
                needed.add(Manifest.permission.READ_MEDIA_VIDEO);
            }
        } else if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
            needed.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        }

        if (!needed.isEmpty()) {
            startupPermissionLauncher.launch(needed.toArray(new String[0]));
        }
    }

    private Intent createImageCaptureIntent() {
        Intent takePictureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (takePictureIntent.resolveActivity(getPackageManager()) == null) {
            return null;
        }
        try {
            String timeStamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            File storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
            File photoFile = File.createTempFile("CampusPulse_" + timeStamp + "_", ".jpg", storageDir);
            Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", photoFile);
            pendingCameraOutputUri = uri;
            takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
            takePictureIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return takePictureIntent;
        } catch (IOException ex) {
            return null;
        }
    }
}
