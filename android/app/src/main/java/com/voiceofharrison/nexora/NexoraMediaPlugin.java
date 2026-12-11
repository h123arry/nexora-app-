package com.voiceofharrison.nexora;

import android.Manifest;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Base64InputStream;
import android.graphics.Bitmap;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import java.io.OutputStream;

@CapacitorPlugin(name = "NexoraMedia", permissions = {
    @Permission(alias = "galleryPhotos", strings = { Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED }),
    @Permission(alias = "galleryVideos", strings = { Manifest.permission.READ_MEDIA_VIDEO, Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED }),
    @Permission(alias = "galleryPhotosTiramisu", strings = { Manifest.permission.READ_MEDIA_IMAGES }),
    @Permission(alias = "galleryVideosTiramisu", strings = { Manifest.permission.READ_MEDIA_VIDEO }),
    @Permission(alias = "legacyGallery", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
})
public class NexoraMediaPlugin extends Plugin {

    private static volatile boolean createExperienceActive = false;

    public static boolean isCreateExperienceActive() {
        return createExperienceActive;
    }

    @PluginMethod
    public void setCreateExperienceActive(PluginCall call) {
        createExperienceActive = Boolean.TRUE.equals(call.getBoolean("active", false));
        call.resolve();
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open Android app settings.", error);
        }
    }

    @PluginMethod
    public void requestGalleryAccess(PluginCall call) {
        String kind = call.getString("kind", "photos");
        if (!kind.equals("photos") && !kind.equals("videos")) {
            call.reject("Choose photos or videos.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 34) {
            requestPermissionForAlias(kind.equals("videos") ? "galleryVideos" : "galleryPhotos", call, "galleryPermissionCallback");
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAlias(kind.equals("videos") ? "galleryVideosTiramisu" : "galleryPhotosTiramisu", call, "galleryPermissionCallback");
        } else {
            requestPermissionForAlias("legacyGallery", call, "galleryPermissionCallback");
        }
    }

    @com.getcapacitor.annotation.PermissionCallback
    private void galleryPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        String kind = call.getString("kind", "photos");
        boolean granted;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            String requested = kind.equals("videos") ? Manifest.permission.READ_MEDIA_VIDEO : Manifest.permission.READ_MEDIA_IMAGES;
            granted = getContext().checkSelfPermission(requested) == android.content.pm.PackageManager.PERMISSION_GRANTED
                || (Build.VERSION.SDK_INT >= 34 && getContext().checkSelfPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) == android.content.pm.PackageManager.PERMISSION_GRANTED);
        } else {
            granted = getContext().checkSelfPermission(Manifest.permission.READ_EXTERNAL_STORAGE) == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void listGalleryMedia(PluginCall call) {
        String kind = call.getString("kind", "photos");
        int offset = Math.max(0, call.getInt("offset", 0));
        int requestedLimit = Math.max(1, Math.min(200, call.getInt("limit", 100)));
        if (!kind.equals("photos") && !kind.equals("videos")) {
            call.reject("Choose photos or videos.");
            return;
        }
        try {
            Uri collection = kind.equals("photos")
                ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                : MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
            String[] projection = kind.equals("photos") ? new String[] {
                MediaStore.MediaColumns._ID,
                MediaStore.MediaColumns.DISPLAY_NAME,
                MediaStore.MediaColumns.MIME_TYPE,
                MediaStore.MediaColumns.DATE_ADDED,
                MediaStore.MediaColumns.SIZE,
                MediaStore.MediaColumns.WIDTH,
                MediaStore.MediaColumns.HEIGHT,
                MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME
            } : new String[] {
                MediaStore.MediaColumns._ID,
                MediaStore.MediaColumns.DISPLAY_NAME,
                MediaStore.MediaColumns.MIME_TYPE,
                MediaStore.MediaColumns.DATE_ADDED,
                MediaStore.MediaColumns.SIZE,
                MediaStore.MediaColumns.WIDTH,
                MediaStore.MediaColumns.HEIGHT,
                MediaStore.Video.VideoColumns.DURATION,
                MediaStore.Video.VideoColumns.BUCKET_DISPLAY_NAME
            };
            String sort = MediaStore.MediaColumns.DATE_ADDED + " DESC";
            try (android.database.Cursor cursor = getContext().getContentResolver().query(collection, projection, null, null, sort)) {
                JSArray items = new JSArray();
                if (cursor != null) {
                    int idColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID);
                    int nameColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME);
                    int mimeColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE);
                    int dateColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DATE_ADDED);
                    int sizeColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE);
                    int widthColumn = cursor.getColumnIndex(MediaStore.MediaColumns.WIDTH);
                    int heightColumn = cursor.getColumnIndex(MediaStore.MediaColumns.HEIGHT);
                    int albumColumn = cursor.getColumnIndex(MediaStore.Images.ImageColumns.BUCKET_DISPLAY_NAME);
                    int durationColumn = cursor.getColumnIndex(MediaStore.Video.VideoColumns.DURATION);
                    int skipped = 0;
                    int added = 0;
                    while (cursor.moveToNext() && added < requestedLimit) {
                        if (skipped++ < offset) continue;
                        long id = cursor.getLong(idColumn);
                        Uri itemUri = Uri.withAppendedPath(collection, String.valueOf(id));
                        String mime = cursor.getString(mimeColumn);
                        Bitmap thumbnail = null;
                        try {
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                thumbnail = getContext().getContentResolver().loadThumbnail(itemUri, new android.util.Size(180, 180), null);
                            } else if (kind.equals("photos")) {
                                thumbnail = MediaStore.Images.Thumbnails.getThumbnail(getContext().getContentResolver(), id, MediaStore.Images.Thumbnails.MINI_KIND, null);
                            } else {
                                thumbnail = MediaStore.Video.Thumbnails.getThumbnail(getContext().getContentResolver(), id, MediaStore.Video.Thumbnails.MINI_KIND, null);
                            }
                        } catch (Exception ignored) { }
                        String thumbnailData = "";
                        if (thumbnail != null) {
                            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
                            thumbnail.compress(Bitmap.CompressFormat.JPEG, 68, bytes);
                            thumbnailData = "data:image/jpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
                            thumbnail.recycle();
                        }
                        JSObject item = new JSObject();
                        item.put("id", String.valueOf(id));
                        item.put("uri", itemUri.toString());
                        item.put("name", cursor.getString(nameColumn));
                        item.put("mimeType", mime == null ? (kind.equals("photos") ? "image/*" : "video/*") : mime);
                        item.put("dateAdded", cursor.getLong(dateColumn) * 1000L);
                        item.put("size", cursor.getLong(sizeColumn));
                        item.put("width", widthColumn >= 0 ? cursor.getInt(widthColumn) : 0);
                        item.put("height", heightColumn >= 0 ? cursor.getInt(heightColumn) : 0);
                        item.put("durationMs", durationColumn >= 0 ? cursor.getLong(durationColumn) : 0L);
                        item.put("album", albumColumn >= 0 ? cursor.getString(albumColumn) : "Recent");
                        item.put("thumbnail", thumbnailData);
                        items.put(item);
                        added++;
                    }
                }
                JSObject result = new JSObject();
                result.put("items", items);
                result.put("nextOffset", offset + items.length());
                result.put("hasMore", items.length() == requestedLimit);
                call.resolve(result);
            }
        } catch (Exception error) {
            call.reject("Could not read the device gallery.", error);
        }
    }

    @PluginMethod
    public void importGalleryMedia(PluginCall call) {
        String uriValue = call.getString("uri");
        String name = call.getString("name", "nexora-media");
        if (uriValue == null || uriValue.isEmpty()) {
            call.reject("Choose a media item first.");
            return;
        }
        java.io.File directory = new java.io.File(getContext().getCacheDir(), "nexora-gallery");
        if (!directory.exists() && !directory.mkdirs()) {
            call.reject("Could not prepare temporary media storage.");
            return;
        }
        java.io.File destination = null;
        try {
            // Remove abandoned gallery imports left by a process interruption.
            java.io.File[] staleImports = directory.listFiles();
            if (staleImports != null) {
                long staleBefore = System.currentTimeMillis() - 24L * 60L * 60L * 1000L;
                for (java.io.File stale : staleImports) {
                    if (stale.isFile() && stale.lastModified() < staleBefore) stale.delete();
                }
            }
            Uri source = Uri.parse(uriValue);
            String mimeType = getContext().getContentResolver().getType(source);
            long sourceSize = -1;
            try (android.database.Cursor metadata = getContext().getContentResolver().query(source, new String[] { android.provider.OpenableColumns.SIZE }, null, null, null)) {
                if (metadata != null && metadata.moveToFirst()) sourceSize = metadata.getLong(0);
            }
            String normalizedName = name.toLowerCase(java.util.Locale.ROOT);
            boolean isVideoMedia = (mimeType != null && mimeType.toLowerCase(java.util.Locale.ROOT).startsWith("video/"))
                || normalizedName.matches(".*\\.(mp4|m4v|mov|webm|ogg|ogv)$");
            // Some Android providers return a generic MIME or no MIME for
            // otherwise valid videos. Use the selected filename as a safe
            // secondary signal so large videos do not inherit the photo cap.
            long maxBytes = isVideoMedia ? 250L * 1024L * 1024L : 12L * 1024L * 1024L;
            if (sourceSize > maxBytes) {
                call.reject(isVideoMedia
                    ? "Videos must be 250 MB or smaller."
                    : "Photos must be 12 MB or smaller.");
                return;
            }
            String safeName = name.replaceAll("[^A-Za-z0-9._-]", "_");
            String extension = safeName.contains(".") ? safeName.substring(safeName.lastIndexOf('.')) : ".media";
            destination = java.io.File.createTempFile("nx-", extension, directory);
            try (java.io.InputStream input = getContext().getContentResolver().openInputStream(source);
                 java.io.OutputStream output = new java.io.FileOutputStream(destination)) {
                if (input == null) throw new IllegalStateException("The selected media is no longer available.");
                byte[] buffer = new byte[1024 * 128];
                int count;
                long copied = 0;
                while ((count = input.read(buffer)) != -1) {
                    copied += count;
                    if (copied > maxBytes) throw new IllegalStateException("The selected media exceeds the supported file size.");
                    output.write(buffer, 0, count);
                }
                output.flush();
            }
            JSObject result = new JSObject();
            result.put("filePath", destination.getAbsolutePath());
            result.put("name", safeName);
            result.put("mimeType", mimeType);
            result.put("size", destination.length());
            call.resolve(result);
        } catch (Exception error) {
            if (destination != null) destination.delete();
            call.reject("Could not import the selected media.", error);
        }
    }


    @PluginMethod
    public void deleteGalleryImport(PluginCall call) {
        String path = call.getString("filePath");
        if (path == null || path.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            java.io.File root = new java.io.File(getContext().getCacheDir(), "nexora-gallery").getCanonicalFile();
            java.io.File candidate = new java.io.File(path).getCanonicalFile();
            if (candidate.getPath().startsWith(root.getPath() + java.io.File.separator)) candidate.delete();
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not clean up temporary gallery media.", error);
        }
    }

    @PluginMethod
    public void saveVideo(PluginCall call) {
        String filename = call.getString("filename");
        String mimeType = call.getString("mimeType", "video/mp4");
        String encoded = call.getString("base64Data");
        if (filename == null || encoded == null || encoded.isEmpty()) {
            call.reject("A filename and encoded video are required.");
            return;
        }
        new Thread(() -> {
            Uri destination = null;
                try {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, "Movies/NEXORA");
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                }
                Uri collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                    : MediaStore.Video.Media.EXTERNAL_CONTENT_URI;
                destination = getContext().getContentResolver().insert(collection, values);
                if (destination == null) throw new IllegalStateException("Could not create a device media entry.");
                long encodedLength = encoded.length();
                long estimatedBytes = Math.max(1L, (encodedLength * 3L) / 4L);
                long writtenBytes = 0L;
                long lastProgressAt = 0L;
                try (InputStream input = new Base64InputStream(
                        new ByteArrayInputStream(encoded.getBytes(StandardCharsets.US_ASCII)), Base64.DEFAULT);
                     OutputStream output = getContext().getContentResolver().openOutputStream(destination)) {
                    if (input == null || output == null) throw new IllegalStateException("Could not open device media storage.");
                    byte[] buffer = new byte[64 * 1024];
                    int count;
                    while ((count = input.read(buffer)) != -1) {
                        output.write(buffer, 0, count);
                        writtenBytes += count;
                        long now = System.currentTimeMillis();
                        if (now - lastProgressAt >= 100L) {
                            JSObject progress = new JSObject();
                            progress.put("progress", Math.min(99, Math.round((writtenBytes * 100.0f) / estimatedBytes)));
                            notifyListeners("videoSaveProgress", progress);
                            lastProgressAt = now;
                        }
                    }
                    output.flush();
                }
                if (writtenBytes <= 0L) throw new IllegalStateException("The encoded video was empty.");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues ready = new ContentValues();
                    ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    int updated = getContext().getContentResolver().update(destination, ready, null, null);
                    if (updated <= 0) throw new IllegalStateException("Android could not finalize the saved video.");
                } else {
                    android.media.MediaScannerConnection.scanFile(getContext(), new String[] { destination.getPath() }, new String[] { mimeType }, null);
                }
                try (android.database.Cursor saved = getContext().getContentResolver().query(destination,
                        new String[] { MediaStore.MediaColumns.SIZE, MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                    if (saved == null || !saved.moveToFirst() || saved.getLong(0) <= 0L) {
                        throw new IllegalStateException("Android could not verify the saved video in your gallery.");
                    }
                }
                JSObject progress = new JSObject();
                progress.put("progress", 100);
                notifyListeners("videoSaveProgress", progress);
                JSObject result = new JSObject();
                result.put("saved", true);
                result.put("uri", destination.toString());
                call.resolve(result);
        } catch (Exception error) {
                if (destination != null) getContext().getContentResolver().delete(destination, null, null);
                call.reject("Could not save the branded video to device storage.", error);
        }
        }, "nexora-gallery-save").start();
    }
}
