#import "RNXtremepushReact.h"

#if __has_include(<XPush/XPush.h>)
#import <XPush/XPush.h>
#define XPUSH_AVAILABLE 1
#else
#define XPUSH_AVAILABLE 0
#endif

@implementation RNXtremepushReact

static NSDictionary *initialNotificationPayload = nil;

RCT_EXPORT_MODULE(Xtremepush)

+ (BOOL)requiresMainQueueSetup
{
    return YES;
}

+ (void)setInitialNotificationPayload:(NSDictionary *)payload
{
    initialNotificationPayload = payload;
    NSLog(@"XtremePush iOS: Stored initial notification payload: %@", payload);
}

- (NSDictionary *)constantsToExport
{
    return @{
        @"isAvailable": @(XPUSH_AVAILABLE),
        @"moduleVersion": @"3.4.2",
        @"sdkAvailable": @(XPUSH_AVAILABLE)
    };
}

RCT_EXPORT_METHOD(hitTag:(NSString *)tag)
{
#if XPUSH_AVAILABLE
    if (tag && tag.length > 0) {
        [XPush hitTag:tag];
        NSLog(@"XtremePush: hitTag called with: %@", tag);
    }
#else
    NSLog(@"XtremePush: hitTag called but SDK not available: %@", tag);
#endif
}

RCT_EXPORT_METHOD(hitTagWithValue:(NSString *)tag withValue:(NSString *)value)
{
#if XPUSH_AVAILABLE
    if (tag && tag.length > 0) {
        [XPush hitTag:tag withValue:value];
        NSLog(@"XtremePush: hitTagWithValue called with: %@, value: %@", tag, value);
    }
#else
    NSLog(@"XtremePush: hitTagWithValue called but SDK not available: %@, %@", tag, value);
#endif
}

RCT_EXPORT_METHOD(hitEvent:(NSString *)event)
{
#if XPUSH_AVAILABLE
    if (event && event.length > 0) {
        [XPush hitEvent:event];
        NSLog(@"XtremePush: hitEvent called with: %@", event);
    }
#else
    NSLog(@"XtremePush: hitEvent called but SDK not available: %@", event);
#endif
}

RCT_EXPORT_METHOD(openInbox)
{
#if XPUSH_AVAILABLE
    dispatch_async(dispatch_get_main_queue(), ^{
        [XPush openInbox];
    });
    NSLog(@"XtremePush: openInbox called");
#else
    NSLog(@"XtremePush: openInbox called but SDK not available");
#endif
}

RCT_EXPORT_METHOD(setUser:(NSString *)user)
{
#if XPUSH_AVAILABLE
    if (user && user.length > 0) {
        [XPush setUser:user];
        NSLog(@"XtremePush: setUser called with: %@", user);
    }
#else
    NSLog(@"XtremePush: setUser called but SDK not available: %@", user);
#endif
}

RCT_EXPORT_METHOD(setExternalId:(NSString *)externalId)
{
#if XPUSH_AVAILABLE
    if (externalId && externalId.length > 0) {
        [XPush setExternalId:externalId];
        NSLog(@"XtremePush: setExternalId called with: %@", externalId);
    }
#else
    NSLog(@"XtremePush: setExternalId called but SDK not available: %@", externalId);
#endif
}

RCT_EXPORT_METHOD(requestNotificationPermissions)
{
#if XPUSH_AVAILABLE
    [XPush registerForRemoteNotificationTypes:XPNotificationType_Alert | XPNotificationType_Sound | XPNotificationType_Badge];
    NSLog(@"XtremePush: requestNotificationPermissions called");
#else
    NSLog(@"XtremePush: requestNotificationPermissions called but SDK not available");
#endif
}

RCT_EXPORT_METHOD(getInitialNotification:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
    NSLog(@"XtremePush iOS: getInitialNotification called");
    
    // Check UserDefaults for payload stored by Swift AppDelegate
    NSDictionary *payload = [[NSUserDefaults standardUserDefaults] objectForKey:@"XPushInitialNotification"];
    
    // Also check static variable for backward compatibility
    if (!payload && initialNotificationPayload) {
        payload = initialNotificationPayload;
    }
    
    if (payload) {
        NSLog(@"XtremePush iOS: Found initial notification payload: %@", payload);
        
        
        [[NSUserDefaults standardUserDefaults] removeObjectForKey:@"XPushInitialNotification"];
        
        NSMutableDictionary *result = [NSMutableDictionary dictionary];
        
        
        if (payload[@"aps"]) {
            NSDictionary *aps = payload[@"aps"];
            if (aps[@"alert"]) {
                if ([aps[@"alert"] isKindOfClass:[NSDictionary class]]) {
                    NSDictionary *alert = aps[@"alert"];
                    if (alert[@"title"]) result[@"title"] = alert[@"title"];
                    if (alert[@"body"]) result[@"text"] = alert[@"body"];
                } else if ([aps[@"alert"] isKindOfClass:[NSString class]]) {
                    result[@"text"] = aps[@"alert"];
                }
            }
            if (aps[@"badge"]) result[@"badge"] = aps[@"badge"];
        }
        
        
        if (payload[@"id"]) result[@"id"] = payload[@"id"];
        if (payload[@"campaignId"]) result[@"campaignId"] = payload[@"campaignId"];
        if (payload[@"deeplink"]) result[@"deeplink"] = payload[@"deeplink"];
        if (payload[@"data"]) result[@"data"] = payload[@"data"];
        
        
        for (NSString *key in payload) {
            if (![key isEqualToString:@"aps"] && !result[key]) {
                result[key] = payload[key];
            }
        }
        
        result[@"platform"] = @"ios";
        result[@"receivedAt"] = @([[NSDate date] timeIntervalSince1970] * 1000);
        
        resolve(result);
    } else {
        NSLog(@"XtremePush iOS: No initial notification found");
        resolve([NSNull null]);
    }
}

@end