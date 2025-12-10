import UserNotifications
import XPush

class NotificationService: UNNotificationServiceExtension {
    var token: String?
    
    override func didReceive(_ request: UNNotificationRequest,
                           withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void) {
        print("XtremePush Service Extension: Processing rich media notification")
        print("XtremePush Service Extension: Request identifier: \(request.identifier)")
        
        self.token = XPush.didReceive(request, withContentHandler: contentHandler)
        
        print("XtremePush Service Extension: Rich media processing initiated")
    }
    
    override func serviceExtensionTimeWillExpire() {
        print("XtremePush Service Extension: Time will expire, finalizing notification")
        
        XPush.serviceExtensionTimeWillExpire(with: token)
        
        print("XtremePush Service Extension: Timeout handling complete")
    }
}