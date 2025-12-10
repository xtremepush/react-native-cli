#import <React/RCTBridgeModule.h>

@interface RNXtremepushReact : NSObject <RCTBridgeModule>

+ (void)setInitialNotificationPayload:(NSDictionary *)payload;

@end