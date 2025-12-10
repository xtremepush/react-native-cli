package com.your.package;

import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.bridge.Arguments;
import android.os.Bundle;
import android.app.Activity;
import org.json.JSONObject;

import static ie.imobile.extremepush.PushConnector.mPushConnector;


public class RNXtremepushReactModule extends ReactContextBaseJavaModule {

    private final ReactApplicationContext reactContext;

    public RNXtremepushReactModule(ReactApplicationContext reactContext) {
        super(reactContext);
        this.reactContext = reactContext;
    }

    @Override
    public String getName() {
        return "Xtremepush";
    }

    @ReactMethod
    public void hitTag(String tag) {
        mPushConnector.hitTag(tag);
    }

    @ReactMethod
    public void hitTagWithValue(String tag, String value) {
        mPushConnector.hitTag(tag, value);
    }

    @ReactMethod
    public void hitEvent(String event){
        mPushConnector.hitEvent(event);
    }

    @ReactMethod
    public void openInbox(){
        mPushConnector.openInbox(getCurrentActivity());
    }

    @ReactMethod
    public void setUser(String user){
        mPushConnector.setUser(user);
    }

    @ReactMethod
    public void setExternalId(String user){
    mPushConnector.setExternalId(user);
    }
     
    @ReactMethod
    public void requestNotificationPermissions() {
        mPushConnector.requestNotificationPermissions(getCurrentActivity());
    }

    private WritableMap safeConvertBundle(Bundle bundle) {
        WritableMap map = Arguments.createMap();
        if (bundle == null) {
            return map;
        }
        
        for (String key : bundle.keySet()) {
            try {
                Object value = bundle.get(key);
                if (value == null) {
                    map.putNull(key);
                } else if (value instanceof String) {
                    map.putString(key, (String) value);
                } else if (value instanceof Integer) {
                    map.putInt(key, (Integer) value);
                } else if (value instanceof Double) {
                    map.putDouble(key, (Double) value);
                } else if (value instanceof Boolean) {
                    map.putBoolean(key, (Boolean) value);
                } else if (value instanceof Bundle) {
                    map.putMap(key, safeConvertBundle((Bundle) value));
                } else {
                    
                    String stringValue = value.toString();
                    map.putString(key, stringValue);
                    android.util.Log.d("XtremePush", "Converted complex object to string for key '" + key + "': " + stringValue);
                }
            } catch (Exception e) {
                android.util.Log.w("XtremePush", "Failed to convert bundle key '" + key + "': " + e.getMessage());
                map.putString(key, "ERROR: " + e.getMessage());
            }
        }
        
        return map;
    }

    private WritableMap extractXtremePushNotification(Bundle bundle) {
        try {
            
            String xtremePushMessageKey = "ie.imobile.extremepush.GCMIntenService.extras_push_message";
            
            if (bundle.containsKey(xtremePushMessageKey)) {
                Object messageObject = bundle.get(xtremePushMessageKey);
                android.util.Log.d("XtremePush", "Found XtremePush message object: " + messageObject);
                android.util.Log.d("XtremePush", "Message object type: " + (messageObject != null ? messageObject.getClass().getName() : "null"));
                
                String jsonString = null;
                
                
                if (messageObject instanceof String) {
                    jsonString = (String) messageObject;
                    android.util.Log.d("XtremePush", "Got message as String: " + jsonString);
                } else {
                    
                    try {
                        jsonString = bundle.getString(xtremePushMessageKey);
                        android.util.Log.d("XtremePush", "Got message using getString(): " + jsonString);
                    } catch (Exception e) {
                        android.util.Log.d("XtremePush", "getString() failed: " + e.getMessage());
                        
                        
                        if (messageObject != null) {
                            jsonString = messageObject.toString();
                            android.util.Log.d("XtremePush", "Using toString(): " + jsonString);
                        }
                    }
                }
                
                if (jsonString != null && !jsonString.isEmpty()) {
                    JSONObject jsonObject = new JSONObject(jsonString);
                    WritableMap notificationMap = Arguments.createMap();
                    
                    if (jsonObject.has("id")) {
                        notificationMap.putString("id", jsonObject.getString("id"));
                    }
                    if (jsonObject.has("title")) {
                        notificationMap.putString("title", jsonObject.getString("title"));
                    }
                    if (jsonObject.has("text")) {
                        notificationMap.putString("text", jsonObject.getString("text"));
                    }
                    if (jsonObject.has("alert")) {
                        notificationMap.putString("alert", jsonObject.getString("alert"));
                    }
                    if (jsonObject.has("deeplink")) {
                        notificationMap.putString("deeplink", jsonObject.getString("deeplink"));
                    }
                    if (jsonObject.has("campaignId")) {
                        notificationMap.putString("campaignId", jsonObject.getString("campaignId"));
                    }
                    if (jsonObject.has("cid")) {
                        notificationMap.putString("cid", jsonObject.getString("cid"));
                    }
                    if (jsonObject.has("type")) {
                        notificationMap.putString("type", jsonObject.getString("type"));
                    }
                    
                    if (jsonObject.has("data")) {
                        JSONObject dataObject = jsonObject.getJSONObject("data");
                        WritableMap dataMap = Arguments.createMap();
                        
                        java.util.Iterator<String> keys = dataObject.keys();
                        while (keys.hasNext()) {
                            String key = keys.next();
                            Object value = dataObject.get(key);
                            if (value instanceof String) {
                                dataMap.putString(key, (String) value);
                            } else if (value instanceof Integer) {
                                dataMap.putInt(key, (Integer) value);
                            } else if (value instanceof Double) {
                                dataMap.putDouble(key, (Double) value);
                            } else if (value instanceof Boolean) {
                                dataMap.putBoolean(key, (Boolean) value);
                            } else {
                                dataMap.putString(key, value.toString());
                            }
                        }
                        notificationMap.putMap("data", dataMap);
                    }
                    
                    // Add additional bundle metadata
                    if (bundle.containsKey("ie.imobile.extremepush.extras_from_notification")) {
                        notificationMap.putBoolean("fromNotification", bundle.getBoolean("ie.imobile.extremepush.extras_from_notification"));
                    }
                    if (bundle.containsKey("XPushAlreadyUsed")) {
                        notificationMap.putBoolean("XPushAlreadyUsed", bundle.getBoolean("XPushAlreadyUsed"));
                    }
                    
                    android.util.Log.d("XtremePush", "Successfully parsed XtremePush notification data");
                    return notificationMap;
                }
            }
            
            if (bundle.containsKey("ie.imobile.extremepush.extras_from_notification") && 
                bundle.getBoolean("ie.imobile.extremepush.extras_from_notification")) {
                android.util.Log.d("XtremePush", "Found XtremePush notification flag but no message data");
            }
            
        } catch (Exception e) {
            android.util.Log.e("XtremePush", "Failed to extract XtremePush notification: " + e.getMessage(), e);
        }
        
        return null;
    }

    private WritableMap tryDirectIntentAccess(Activity activity) {
        try {
            android.content.Intent intent = activity.getIntent();
            android.util.Log.d("XtremePush", "Direct intent access - intent: " + (intent != null ? "exists" : "null"));
            
            if (intent != null) {
                Bundle extras = intent.getExtras();
                android.util.Log.d("XtremePush", "Direct intent access - extras: " + (extras != null ? extras.toString() : "null"));
                
                if (extras != null) {
                    // List all keys for debugging
                    java.util.Set<String> keys = extras.keySet();
                    android.util.Log.d("XtremePush", "Direct intent access - available keys: " + keys.toString());
                    
                    // Check if this looks like a notification intent
                    if (extras.containsKey("ie.imobile.extremepush.GCMIntenService.extras_push_message") ||
                        extras.containsKey("ie.imobile.extremepush.extras_from_notification")) {
                        
                        android.util.Log.d("XtremePush", "Direct intent access - found XtremePush keys, extracting...");
                        WritableMap notificationData = extractXtremePushNotification(extras);
                        if (notificationData != null) {
                            android.util.Log.d("XtremePush", "Direct intent access succeeded");
                            return notificationData;
                        } else {
                            android.util.Log.d("XtremePush", "Direct intent access - extraction returned null");
                        }
                    } else {
                        android.util.Log.d("XtremePush", "Direct intent access - no XtremePush keys found");
                    }
                }
            }
            android.util.Log.d("XtremePush", "Direct intent access - no notification data found");
        } catch (Exception e) {
            android.util.Log.e("XtremePush", "Direct intent access failed: " + e.getMessage(), e);
        }
        return null;
    }

    @ReactMethod
    public void debugIntentExtras(Promise promise) {
        try {
            Activity currentActivity = getCurrentActivity();
            if (currentActivity != null) {
                android.content.Intent intent = currentActivity.getIntent();
                if (intent != null && intent.getExtras() != null) {
                    Bundle extras = intent.getExtras();
                    WritableMap extrasMap = safeConvertBundle(extras);
                    android.util.Log.d("XtremePush", "Intent extras: " + extras.toString());
                    promise.resolve(extrasMap);
                } else {
                    android.util.Log.d("XtremePush", "No intent extras found");
                    promise.resolve(null);
                }
            } else {
                android.util.Log.d("XtremePush", "No current activity for intent check");
                promise.resolve(null);
            }
        } catch (Exception e) {
            android.util.Log.e("XtremePush", "Exception in debugIntentExtras: " + e.getMessage(), e);
            promise.reject("ERR_UNEXPECTED_EXCEPTION", e);
        }
    }

    @ReactMethod
    public void getInitialNotification(Promise promise) {
        try {
            Activity currentActivity = getCurrentActivity();
            android.util.Log.d("XtremePush", "getInitialNotification called");
            
            if (currentActivity != null) {
                android.util.Log.d("XtremePush", "Current activity: " + currentActivity.getClass().getSimpleName());
                
                if (currentActivity.getClass().getSimpleName().equals("MainActivity")) {
                    // Use reflection to access the static field in MainActivity
                    Class<?> mainActivityClass = currentActivity.getClass();
                    android.util.Log.d("XtremePush", "MainActivity class: " + mainActivityClass.getName());
                    
                    Bundle payload = null;
                    
                    // For Kotlin companion object, we need to access the static field directly on the MainActivity class
                    // Kotlin's @JvmStatic companion object fields are compiled to static fields on the outer class
                    try {
                        java.lang.reflect.Field staticField = mainActivityClass.getDeclaredField("initialNotificationPayload");
                        staticField.setAccessible(true);
                        payload = (Bundle) staticField.get(null);
                        android.util.Log.d("XtremePush", "Kotlin @JvmStatic field access succeeded, payload: " + (payload != null ? payload.toString() : "null"));
                    } catch (Exception staticFieldException) {
                        android.util.Log.d("XtremePush", "Static field access failed: " + staticFieldException.getMessage() + ", trying Companion object access");
                        
                        // Fallback: Try Kotlin Companion object access
                        try {
                            java.lang.reflect.Field companionField = mainActivityClass.getField("Companion");
                            Object companion = companionField.get(null);
                            
                            if (companion != null) {
                                Class<?> companionClass = companion.getClass();
                                java.lang.reflect.Field payloadField = companionClass.getDeclaredField("initialNotificationPayload");
                                payloadField.setAccessible(true);
                                payload = (Bundle) payloadField.get(companion);
                                android.util.Log.d("XtremePush", "Kotlin Companion object access succeeded, payload: " + (payload != null ? payload.toString() : "null"));
                            } else {
                                android.util.Log.e("XtremePush", "Companion object is null");
                            }
                        } catch (Exception companionException) {
                            android.util.Log.e("XtremePush", "Companion object access also failed: " + companionException.getMessage());
                            
                            // Last resort: Try direct public field access (for Java MainActivity)
                            try {
                                java.lang.reflect.Field field = mainActivityClass.getField("initialNotificationPayload");
                                payload = (Bundle) field.get(null);
                                android.util.Log.d("XtremePush", "Java public field access succeeded, payload: " + (payload != null ? payload.toString() : "null"));
                            } catch (Exception directFieldException) {
                                android.util.Log.e("XtremePush", "All reflection approaches failed: " + directFieldException.getMessage());
                            }
                        }
                    }
                    
                   
                    try {
                        
                        android.util.Log.d("XtremePush", "MainActivity field found, payload: " + (payload != null ? payload.toString() : "null"));
                        
                        if (payload != null) {
                            
                            WritableMap notificationData = extractXtremePushNotification(payload);
                            
                            if (notificationData != null) {
                                android.util.Log.d("XtremePush", "Successfully extracted XtremePush notification data");
                                promise.resolve(notificationData);
                                
                                try {
                                    
                                    java.lang.reflect.Field staticField = mainActivityClass.getDeclaredField("initialNotificationPayload");
                                    staticField.setAccessible(true);
                                    staticField.set(null, null);
                                    android.util.Log.d("XtremePush", "Cleared payload (Kotlin @JvmStatic approach)");
                                } catch (Exception staticClearException) {
                                    try {
                                        java.lang.reflect.Field companionField = mainActivityClass.getField("Companion");
                                        Object companion = companionField.get(null);
                                        if (companion != null) {
                                            Class<?> companionClass = companion.getClass();
                                            java.lang.reflect.Field payloadField = companionClass.getDeclaredField("initialNotificationPayload");
                                            payloadField.setAccessible(true);
                                            payloadField.set(companion, null);
                                            android.util.Log.d("XtremePush", "Cleared payload (Kotlin Companion approach)");
                                        }
                                    } catch (Exception companionClearException) {
                                        try {
                                            java.lang.reflect.Field field = mainActivityClass.getField("initialNotificationPayload");
                                            field.set(null, null);
                                            android.util.Log.d("XtremePush", "Cleared payload (Java public field approach)");
                                        } catch (Exception directClearException) {
                                            android.util.Log.w("XtremePush", "Failed to clear payload with all approaches: " + directClearException.getMessage());
                                        }
                                    }
                                }
                                return; 
                            } else {
                                android.util.Log.d("XtremePush", "No XtremePush notification data found, returning raw bundle");
                                WritableMap payloadMap = safeConvertBundle(payload);
                                promise.resolve(payloadMap);
                                
                                
                                try {
                                    java.lang.reflect.Field staticField = mainActivityClass.getDeclaredField("initialNotificationPayload");
                                    staticField.setAccessible(true);
                                    staticField.set(null, null);
                                    android.util.Log.d("XtremePush", "Cleared payload (Kotlin @JvmStatic approach)");
                                } catch (Exception staticClearException) {
                                    try {
                                        java.lang.reflect.Field companionField = mainActivityClass.getField("Companion");
                                        Object companion = companionField.get(null);
                                        if (companion != null) {
                                            Class<?> companionClass = companion.getClass();
                                            java.lang.reflect.Field payloadField = companionClass.getDeclaredField("initialNotificationPayload");
                                            payloadField.setAccessible(true);
                                            payloadField.set(companion, null);
                                            android.util.Log.d("XtremePush", "Cleared payload (Kotlin Companion approach)");
                                        }
                                    } catch (Exception companionClearException) {
                                        try {
                                            java.lang.reflect.Field field = mainActivityClass.getField("initialNotificationPayload");
                                            field.set(null, null);
                                            android.util.Log.d("XtremePush", "Cleared payload (Java public field approach)");
                                        } catch (Exception directClearException) {
                                            android.util.Log.w("XtremePush", "Failed to clear payload with all approaches: " + directClearException.getMessage());
                                        }
                                    }
                                }
                                return;
                            }
                        }
                        
                        android.util.Log.d("XtremePush", "MainActivity payload was null or unusable, trying fallback: direct intent access");
                        WritableMap fallbackData = tryDirectIntentAccess(currentActivity);
                        if (fallbackData != null) {
                            android.util.Log.d("XtremePush", "Fallback succeeded - returning direct intent data");
                            promise.resolve(fallbackData);
                        } else {
                            android.util.Log.d("XtremePush", "No notification data found in MainActivity or direct intent access");
                            promise.resolve(null);
                        }
                    } catch (Exception payloadProcessingException) {
                        android.util.Log.e("XtremePush", "Error processing payload: " + payloadProcessingException.getMessage());
                        // Fallback: try to get data directly from current intent
                        android.util.Log.d("XtremePush", "Trying fallback after processing error: direct intent access");
                        WritableMap fallbackData = tryDirectIntentAccess(currentActivity);
                        if (fallbackData != null) {
                            android.util.Log.d("XtremePush", "Fallback succeeded after processing error");
                            promise.resolve(fallbackData);
                        } else {
                            promise.resolve(null);
                        }
                    }
                } else {
                    android.util.Log.d("XtremePush", "Current activity is not MainActivity");
                    promise.resolve(null);
                }
            } else {
                android.util.Log.d("XtremePush", "No current activity found");
                promise.resolve(null);
            }
        } catch (Exception e) {
            android.util.Log.e("XtremePush", "Exception in getInitialNotification: " + e.getMessage(), e);
            promise.reject("ERR_UNEXPECTED_EXCEPTION", e);
        }
    }

}