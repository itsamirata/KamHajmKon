# Eitaa Mini Apps Technical Documentation

A comprehensive, developer-ready technical reference for building, securing, and deploying Eitaa Mini Apps ("برنامک‌های ایتا"). This documentation synthesizes official developer resources provided by the Eitaa platform into a unified guide.

---

## 1. Executive Summary & Architectural Overview

Eitaa Mini Apps represent an integrated web-application framework within the Eitaa messaging ecosystem. They enable developers to deploy interactive web applications—ranging from e-commerce stores, mini-games, and utility tools to organizational and public service portals—directly inside the Eitaa mobile and desktop applications without requiring users to download or install external applications.

### Architectural Model

The architecture of an Eitaa Mini App relies on a multi-layer container model:

1. **Host Client Container (Eitaa App)**: Renders an embedded web view (WebView) upon user initiation (e.g., tapping a channel/chat button or menu link).
2. **Web Application Engine**: Executes standard web technologies (HTML5, CSS3, JavaScript) hosted on a remote, developer-controlled HTTPS server.
3. **Eitaa JavaScript SDK Bridge (`eitaa-web-app.js`)**: A client-side JavaScript bridge injected into the web application that exposes host platform APIs, UI elements, theme parameters, device sensors, and secure user identity data.
4. **Developer Backend Server**: Validates cryptographic payloads originating from the client, handles business logic, and integrates with external APIs or payment processors.

```
+-----------------------------------------------------------------------+
|                              Eitaa App                                |
|  +-----------------------------------------------------------------+  |
|  |                        Embedded WebView                         |  |
|  |  +-----------------------------------------------------------+  |  |
|  |  |                 Developer Web Application                 |  |  |
|  |  |                                                           |  |  |
|  |  |  +-----------------------------------------------------+  |  |  |
|  |  |  |             Eitaa JS SDK (window.Eitaa)             |  |  |  |
|  |  +--+--------------------------+--------------------------+--+  |  |
|  +--------------------------------|--------------------------------+  |
+-----------------------------------|-----------------------------------+
                                    | Secure HTTPS & HMAC Payload
                                    v
                  +-----------------------------------+
                  |      Developer Backend Server     |
                  +-----------------------------------+
```

---

## 2. Developer Prerequisites & App Registration

Before building an Eitaa Mini App, developers must satisfy specific platform infrastructure and registration prerequisites.

### Platform Prerequisites

* **Valid Domain & SSL**: Applications must be hosted on an accessible web domain configured with valid **HTTPS** (SSL/TLS encryption). HTTP endpoints are strictly rejected by the platform.
* **No Redirect Constraints**: The registered entry-point URL must resolve directly to the destination application page without intermediate HTTP/HTTPS redirects.
* **Web Hosting Infrastructure**: Applications can be hosted on standard hosting solutions, including shared hosting (cPanel, DirectAdmin), Cloud/PaaS platforms (Vercel, Netlify), static hosts (GitHub Pages), or dedicated Virtual Private Servers (VPS).
* **Eitaa Client Account**: Access to the Eitaa messaging application is required to interact with the platform management bot.

### App Registration Procedure

App registration and lifecycle management are conducted through the official `@myminiapp_app` bot within Eitaa.

1. Open the Eitaa application and search for the management bot: `@myminiapp_app` (برنامک من).
2. Navigate to the **My Apps** (برنامه‌های من) section and select **Add App** (افزودن برنامه).
3. Complete the app configuration form with the following parameters:

| Field Name | Description | Example / Constraint |
| :--- | :--- | :--- |
| **App Image** (تصویر برنامه) | Square profile graphic representing the application. | High-resolution square PNG/JPEG |
| **App Name** (نام برنامه) | Human-readable title displayed in Eitaa UI. | `Simple Calculator` |
| **Username** (نام کاربری) | Unique platform identifier for deep-linking. | `my_app` (Note: `_app` suffix is appended automatically) |
| **Biography** (بیوگرافی برنامه) | Concise description of the application's functionality. | Functional overview for users |
| **Button Title** (عنوان دکمه) | Label on the action button inside Eitaa chats/channels. | `Open App` or `Start` |
| **Target URL** (آدرس دکمه) | Direct HTTPS entry-point URL of the web application. | `https://yourdomain.com/app/index.html` |

Upon submission, if the URL is valid and HTTPS-enabled, the bot generates a unique Eitaa mini-app link for testing and distribution.

---

## 3. SDK Installation and Lifecycle Initialization

The Eitaa JavaScript SDK acts as the primary communication link between the web application running in the WebView and the Eitaa client environment.

### Official SDK Inclusion

To initialize the SDK, place the official script tag inside the `<head>` section of your HTML page **before any other scripts**:

```html
<script src="https://developer.eitaa.com/eitaa-web-app.js"></script>
```

> **Critical Warning Regarding Local SDK Hosting**  
> Developers must **never** download, bundle, or host `eitaa-web-app.js` locally on their own servers. The script must always be loaded directly from Eitaa's official CDN (`https://developer.eitaa.com/eitaa-web-app.js`).  
>  
> *Reasons specified in official Eitaa documentation:*
> 1. **Functional Updates**: Future revisions introduce performance enhancements, new client capabilities, and client compatibility fixes that local scripts miss.
> 2. **Security Patches**: Critical security remedies are continuously rolled out through the official CDN URL.
> 3. **Client Desynchronization**: Stale local SDK files can become desynchronized with updated Eitaa native app builds, causing application instability or complete failure.
> 4. **Technical Support**: Official Eitaa support may refuse assistance for issues originating from locally hosted SDK files.

### Lifecycle Initialization & `ready()` Signal

When the SDK script loads, it attaches the global object `window.Eitaa.WebApp` to the browser environment.

To optimize the startup user experience, the SDK provides the `ready()` method. Calling `ready()` signals to the host Eitaa application that the Mini App has completed loading its critical assets, styles, and initial state authentication, enabling the host client to hide its loading placeholder and reveal the Mini App interface smoothly.

```javascript
// Verify SDK presence and inform host client when UI is ready
if (window.Eitaa && window.Eitaa.WebApp) {
    // Perform initial setup or data loading...
    window.Eitaa.WebApp.ready();
    console.log("Eitaa Mini App SDK initialized and ready.");
} else {
    console.warn("Eitaa SDK is not accessible. Running outside Eitaa client WebView.");
}
```

### Complete HTML Starter Template

```html
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Eitaa Mini App Starter</title>
    <!-- Eitaa JS SDK - Must be included directly from official CDN -->
    <script src="https://developer.eitaa.com/eitaa-web-app.js"></script>
    <style>
        body {
            font-family: system-ui, -apple-system, sans-serif;
            background-color: var(--tg-theme-bg-color, #ffffff);
            color: var(--tg-theme-text-color, #222222);
            margin: 0;
            padding: 20px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            box-sizing: border-box;
        }
        .card {
            background-color: var(--tg-theme-secondary-bg-color, #f4f4f5);
            border-radius: 12px;
            padding: 16px;
            width: 100%;
            max-width: 400px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
            text-align: center;
        }
        button {
            background-color: var(--tg-theme-button-color, #3182ce);
            color: var(--tg-theme-button-text-color, #ffffff);
            border: none;
            padding: 12px 24px;
            border-radius: 8px;
            font-size: 16px;
            cursor: pointer;
            margin-top: 12px;
        }
    </style>
</head>
<body>
    <div class="card">
        <h1>سلام از برنامک ایتا!</h1>
        <p id="platform-info">در حال دریافت اطلاعات...</p>
        <button id="close-btn">بستن برنامک</button>
    </div>

    <script>
        document.addEventListener("DOMContentLoaded", function () {
            const app = window.Eitaa?.WebApp;

            if (app) {
                // Signal to Eitaa host that application UI is prepared
                app.ready();

                // Display platform information
                document.getElementById("platform-info").innerText = 
                    `پلتفرم: ${app.platform} | نسخه SDK: ${app.version}`;

                // Setup close button listener
                document.getElementById("close-btn").addEventListener("click", function () {
                    app.close();
                });
            } else {
                document.getElementById("platform-info").innerText = 
                    "برنامه خارج از محیط ایتا اجرا شده است.";
            }
        });
    </script>
</body>
</html>
```

---

## 4. `window.Eitaa.WebApp` Properties and Method Reference

The `window.Eitaa.WebApp` namespace provides complete state variables, control flags, and API methods for interacting with the native host container.

### State Properties

| Property | Type | Description |
| :--- | :--- | :--- |
| `initData` | `String` | Raw, query-string-formatted payload passed from Eitaa client for server-side authentication validation. |
| `initDataUnsafe` | `Object` | Parsed JavaScript object containing client data (`WebAppInitData`). *Do not trust for backend operations without verification.* |
| `version` | `String` | The version string of the JS SDK supported by the user's current Eitaa client installation. |
| `platform` | `String` | The operating platform of the user's Eitaa app (e.g., `android`, `ios`, `desktop`, `web`). |
| `colorScheme` | `String` | Current color scheme active in Eitaa client (`light` or `dark`). Exposed in CSS as `var(--tg-color-scheme)`. |
| `themeParams` | `Object` | Object containing theme settings and palette variables (`ThemeParams`). |
| `isExpanded` | `Boolean` | `true` if the Mini App viewport is expanded to maximum available height; `false` if in partial-height modal state. |
| `isActive` | `Boolean` | `true` if the Mini App is currently focused and visible to the user. |
| `isFullscreen` | `Boolean` | `true` if the application is currently running in fullscreen mode. |
| `isSpeakerOn` | `Boolean` | `true` if audio output is routed through external speaker; `false` if routed through earpiece. |
| `isOrientationLocked` | `Boolean` | `true` if device screen rotation is locked by the Mini App. |
| `isWindowSecureEnabled` | `Boolean` | `true` if screenshot and screen recording protection is actively enabled. |
| `viewportHeight` | `Float` | The current visible viewport height of the Mini App. Also bound to CSS variable `var(--tg-viewport-height)`. |
| `headerColor` | `String` | The background color of the top application header formatted as `#RRGGBB`. |
| `backgroundColor` | `String` | The background color of the main WebView container formatted as `#RRGGBB`. |
| `isClosingConfirmationEnabled` | `Boolean` | `true` if Eitaa displays a confirmation prompt before closing the app. |
| `isVerticalSwipesEnabled` | `Boolean` | `true` if downward vertical swipe gestures are allowed to collapse or close the WebView. |

### Core SDK Methods

#### Window & Viewport Management

* `expand()`: Expands the Mini App container to the maximum available screen height.
* `close()`: Closes the Mini App WebView immediately.
* `requestFullscreen()`: Requests the host container to transition the Mini App to full-screen mode.
* `exitFullscreen()`: Exits full-screen mode, returning to standard container bounds.
* `lockOrientation()`: Locks screen rotation to the current device orientation.
* `unlockOrientation()`: Unlocks device orientation constraints.
* `enableVerticalSwipes()`: Enables vertical swipe gestures for collapsing or closing the app container.
* `disableVerticalSwipes()`: Disables vertical swipe-to-close gestures. Useful when Mini Apps contain interactive elements (e.g., canvas drawings, drag-and-drop lists, custom maps) that conflict with window swipe gestures.
* `enableWindowSecure()`: Prevents screen capture, screenshots, and video recording of the Mini App window on supported operating systems.
* `disableWindowSecure()`: Disables window security protections.
* `requestToggleSpeaker()`: Toggles client audio output routing between the external speaker and internal earpiece.

#### Theming & UI Customization

* `setHeaderColor(color)`: Updates the header background color. Accepts hex color string `#RRGGBB` or color keywords supported by the client.
* `setBackgroundColor(color)`: Updates the main WebView background color (`#RRGGBB`).
* `enableClosingConfirmation()`: Configures Eitaa to show a native prompt asking the user for confirmation when attempting to close the app.
* `disableClosingConfirmation()`: Removes closing confirmation prompts.

#### Event Subscriptions

* `onEvent(eventType, eventHandler)`: Subscribes a callback function to a designated SDK event.
* `offEvent(eventType, eventHandler)`: Unsubscribes a previously registered event handler.
* `isVersionAtLeast(version)`: Returns `true` if the running Eitaa client SDK version meets or exceeds the specified version string.

#### Native Popups & Dialogs

* `showAlert(message [, callback])`: Displays a native Eitaa alert dialog containing `message` and an "OK"/"Close" button. Triggers optional callback upon dismissal.
* `showConfirm(message [, callback])`: Displays a native confirmation modal with "OK" and "Cancel" buttons. The callback receives a boolean argument (`true` if user confirmed).
* `showPopup(params [, callback])`: Displays a highly customizable native popup defined by `PopupParams`. Callback receives the `id` of the button tapped by the user.
* `showScanQrPopup(params [, callback])`: Opens native camera view for scanning QR codes. Transmits scanned string via `qrTextReceived` event or callback.
* `closeScanQrPopup()`: Programmatically closes the QR scanner window.

#### System Link & File Downloads

* `openLink(url [, options])`: Opens a standard external web link in an external system browser without closing the Mini App.  
  *Important Requirement*: Must be invoked directly from a user interaction event handler (e.g., button click). **Payment gateways must always be launched externally using `openLink`.**
* `openEitaaLink(url)`: Opens an Eitaa internal link (e.g., channel, message, or bot link) inside the host Eitaa application without terminating the Mini App session.
* `downloadFile(params)`: Prompts the host client to initiate a native file download using parameters specified in `DownloadFileParams`.

#### Device Home Screen Shortcut

* `addToHomeScreen()`: Displays a native platform prompt asking the user to place a Mini App shortcut on their mobile device home screen.
* `checkHomeScreenStatus()`: Asynchronously checks whether the Mini App shortcut currently exists on the user's home screen.

---

## 5. UI Components: BackButton, MainButton & Sub-Objects

The Eitaa SDK provides dedicated controller objects for interacting with persistent native UI components rendered in the Eitaa application container.

### BackButton Controller

The `BackButton` object manages the back arrow icon positioned in the top-left (or top-right in RTL layouts) navigation header of the Eitaa host application. It is essential for multi-page or nested view navigation within a Mini App.

```javascript
const backButton = window.Eitaa.WebApp.BackButton;

// Check initial visibility state
console.log("Is BackButton visible?", backButton.isVisible);

// Show the BackButton when user enters a nested screen
function navigateToSubPage() {
    document.getElementById("main-view").style.display = "none";
    document.getElementById("sub-view").style.display = "block";
    
    // Display native BackButton in Eitaa header
    backButton.show();
}

// Handle BackButton click event
function handleBackClick() {
    document.getElementById("sub-view").style.display = "none";
    document.getElementById("main-view").style.display = "block";
    
    // Hide BackButton when returning to root screen
    backButton.hide();
}

// Attach event listener
backButton.onClick(handleBackClick);
```

#### BackButton API Summary

* `isVisible`: `Boolean` property representing visibility state.
* `show()`: Makes the native BackButton visible in the Eitaa header bar.
* `hide()`: Hides the native BackButton.
* `onClick(callback)`: Registers a handler function triggered when the user taps the BackButton.
* `offClick(callback)`: Removes a registered handler function.

### MainButton (`BottomButton`)

Accessed via `window.Eitaa.WebApp.MainButton`, this object controls a sticky action button rendered across the bottom edge of the Mini App container view.

* `text`: `String` - Label text displayed on the button.
* `color`: `String` - Background hex color.
* `textColor`: `String` - Text hex color.
* `isVisible`: `Boolean` - Visibility indicator.
* `isActive`: `Boolean` - Enabled/disabled state.
* `isProgressVisible`: `Boolean` - Loading spinner indicator.
* `show()`, `hide()`, `enable()`, `disable()`, `showProgress()`, `hideProgress()`: Visibility and state controls.
* `onClick(callback)`, `offClick(callback)`: Click handler bindings.

### SettingsButton & Secondary Controllers

* `SettingsButton` (`window.Eitaa.WebApp.SettingsButton`): Controls the visibility and click handling of a settings entry placed in the native context menu of the Mini App.
* `HapticFeedback` (`window.Eitaa.WebApp.HapticFeedback`): Generates physical tactile vibration feedback on supported devices during user actions (`impactOccurred`, `notificationOccurred`, `selectionChanged`).
* `BiometricManager` (`window.Eitaa.WebApp.BiometricManager`): Coordinates hardware-level biometric authentication (fingerprint/facial scanning) on supported platforms.

---

## 6. Authentication, Security & Backend Hash Verification

Secure identity verification is a foundational requirement for production Mini Apps.

### Client-Side Payloads: `initData` vs `initDataUnsafe`

When Eitaa launches a Mini App, it appends identity and state query parameters to the WebView URL:

* `initDataUnsafe`: A client-parsed JavaScript object containing basic user details (e.g., `user.id`, `user.first_name`, `user.last_name`, `user.username`, `user.language_code`).  
  > **Security Directive**: Data inside `initDataUnsafe` is entirely unverified on the client side and can be easily spoofed or tampered with by malicious users. **Never** trust `initDataUnsafe` for authenticating users, granting access, authorizing payments, or conducting server database transactions.
* `initData`: A raw, signed URL query string containing the exact user attributes, session parameters (`query_id`, `auth_date`), and a cryptographic `hash` generated by Eitaa servers. **This raw string must be transmitted to your backend server for cryptographic validation.**

### User Privacy & Contact Sharing (`requestContact`)

Eitaa Mini Apps support requesting user permissions for specific capabilities:

* `requestWriteAccess([callback])`: Asks permission to allow the Mini App's associated bot to send direct messages to the user in Eitaa.
* `requestContact([callback])`: Displays a native prompt asking the user to share their mobile phone number with the Mini App.

> **Strict Platform Compliance Policy**  
> 1. **User identity MUST be established via `initData` hash verification** (using the numeric Eitaa User ID).  
> 2. Receiving a user's phone number via `requestContact` **must not** be used as the mandatory primary login or authentication mechanism.  
> 3. Requesting contact numbers is permissible **only** when genuinely required for operational services (e.g., physical goods delivery or verified governmental procedures).  
> 4. Applications that force phone-number-based login will be **rejected** during review in the Eitaa App Center (مرکز برنامک‌ها).

### Cryptographic Verification Algorithm (HMAC-SHA256)

To confirm that an `initData` string originated from Eitaa and has not been altered, the developer backend must perform hash validation:

1. Parse the raw `initData` query string into key-value pairs.
2. Extract the `hash` parameter from the dataset.
3. Sort all remaining key-value pairs alphabetically by key.
4. Format sorted pairs into a line-break-delimited data check string (`key=value\nkey2=value2`).
5. Generate a secret key by hashing the Eitaa Bot Token using HMAC-SHA256 with the constant string `"WebAppData"` as the key.
6. Calculate the HMAC-SHA256 signature of the data check string using the derived secret key.
7. Compare the calculated hex signature against the provided `hash` value.

```
+------------------+             +--------------------+
|   initData String |             | Eitaa Bot Token    |
+--------+---------+             +---------+----------|
         |                                 |
         | (Extract hash)                  | HMAC-SHA256("WebAppData", Token)
         v                                 v
+------------------+             +--------------------+
| Data Check String|             | Derived Secret Key |
+--------+---------+             +---------+----------+
         |                                 |
         +----------------+----------------+
                          |
                          v HMAC-SHA256(SecretKey, DataCheckString)
              +-----------------------+
              | Calculated Hex Digest | <===> Compare with received 'hash'
              +-----------------------+
```

### Python Backend Implementation Example

```python
import hmac
import hashlib
import urllib.parse
import json

def verify_eitaa_init_data(init_data_raw: str, bot_token: str) -> tuple[bool, dict]:
    """
    Validates Eitaa Mini App raw initData string using HMAC-SHA256.
    Returns a tuple of (is_valid: bool, parsed_user_data: dict).
    """
    try:
        # Parse query string into dictionary of parameters
        parsed_params = dict(urllib.parse.parse_qsl(init_data_raw, keep_blank_values=True))
        
        if "hash" not in parsed_params:
            return False, {}

        received_hash = parsed_params.pop("hash")

        # Sort remaining key-value pairs alphabetically
        data_check_arr = [f"{key}={value}" for key, value in sorted(parsed_params.items())]
        data_check_string = "\n".join(data_check_arr)

        # Step 1: Compute secret key = HMAC-SHA256("WebAppData", bot_token)
        secret_key = hmac.new(
            key=b"WebAppData",
            msg=bot_token.encode("utf-8"),
            digestmod=hashlib.sha256
        ).digest()

        # Step 2: Compute calculated hash = HMAC-SHA256(secret_key, data_check_string)
        calculated_hash = hmac.new(
            key=secret_key,
            msg=data_check_string.encode("utf-8"),
            digestmod=hashlib.sha256
        ).hexdigest()

        # Step 3: Constant-time comparison to prevent timing attacks
        is_valid = hmac.compare_digest(calculated_hash, received_hash)

        if is_valid:
            user_info = json.loads(parsed_params.get("user", "{}"))
            return True, user_info
        else:
            return False, {}

    except Exception as e:
        print(f"Verification error: {e}")
        return False, {}

# Example Usage
if __name__ == "__main__":
    BOT_TOKEN = "YOUR_EITAA_BOT_TOKEN_HERE"
    SAMPLE_INIT_DATA = "query_id=STATION_123&user=%7B%22id%22%3A12345678%2C%22first_name%22%3A%22Ali%22%7D&auth_date=1700000000&hash=abc123def456..."

    valid, user_data = verify_eitaa_init_data(SAMPLE_INIT_DATA, BOT_TOKEN)
    if valid:
        print(f"Authentication successful for User ID: {user_data.get('id')}")
    else:
        print("Authentication failed: Invalid signature.")
```

### Node.js Backend Implementation Example

```javascript
const crypto = require('crypto');

function verifyEitaaInitData(initDataRaw, botToken) {
    try {
        const urlParams = new URLSearchParams(initDataRaw);
        const hash = urlParams.get('hash');
        
        if (!hash) return { isValid: false, user: null };

        urlParams.delete('hash');

        // Sort parameters alphabetically and construct data check string
        const paramsArray = Array.from(urlParams.entries());
        paramsArray.sort(([a], [b]) => a.localeCompare(b));
        
        const dataCheckString = paramsArray
            .map(([key, value]) => `${key}=${value}`)
            .join('\n');

        // Step 1: Compute secret key
        const secretKey = crypto
            .createHmac('sha256', 'WebAppData')
            .update(botToken)
            .digest();

        // Step 2: Calculate HMAC signature
        const calculatedHash = crypto
            .createHmac('sha256', secretKey)
            .update(dataCheckString)
            .digest('hex');

        // Step 3: Secure comparison
        const isValid = crypto.timingSafeEqual(
            Buffer.from(calculatedHash, 'hex'),
            Buffer.from(hash, 'hex')
        );

        const userJson = urlParams.get('user');
        const user = userJson ? JSON.parse(userJson) : null;

        return { isValid, user };

    } catch (error) {
        console.error('Validation exception:', error);
        return { isValid: false, user: null };
    }
}
```

---

## 7. Event Handling Reference

Applications subscribe to native host events using `window.Eitaa.WebApp.onEvent(eventType, eventHandler)`.

### Supported Event Types

| Event Name | Parameter Passed | Description |
| :--- | :--- | :--- |
| `themeChanged` | None | Triggered when the user toggles light/dark mode or alters Eitaa theme settings. |
| `viewportChanged` | Object `{ isStateStable: Boolean }` | Fires continuously while the Mini App container height or viewport is resizing. `isStateStable` evaluates to `true` when animation completes. |
| `mainButtonClicked` | None | Fires when the user taps the sticky native `MainButton`. |
| `backButtonClicked` | None | Fires when the native header `BackButton` is clicked. |
| `settingsButtonClicked` | None | Fires when the user selects the Mini App settings item in the context menu. |
| `popupClosed` | Object `{ id: String }` | Fires when a native popup opened via `showPopup` is closed. Contains the string ID of the tapped button. |
| `qrTextReceived` | Object `{ data: String }` | Fires when the native QR scanner (`showScanQrPopup`) reads a QR code. |
| `clipboardTextReceived` | Object `{ data: String }` | Transmits text content read from device clipboard when requested by Mini App. |
| `writeAccessRequested` | Object `{ status: String }` | Returns outcome of write permission request (`allowed` or `cancelled`). |
| `phoneRequested` | Object `{ status: String }` | Returns user response status for contact phone number sharing requests. |

---

## 8. Eitaa vs. Telegram Technical Discrepancies & Platform Specifics

While the Eitaa JS SDK presents API naming conventions similar to Telegram Mini Apps for developer familiarity, developers must observe critical implementation differences specific to Eitaa:

1. **Bot Registration Ecosystem**: Registration and management are handled strictly via Eitaa's native `@myminiapp_app` bot. Commands, tokens, and registration panels are hosted on Eitaa infrastructure (`developer.eitaa.com`).
2. **Domain & Link Constraints**: Eitaa strictly enforces HTTPS domains without HTTP redirects. Deep-linking utilizes Eitaa protocol links (`openEitaaLink`).
3. **Payment Gateways & External URLs**: In Eitaa, online payment processing gateways **cannot** be rendered inside the internal Mini App WebView. Developers must invoke `window.Eitaa.WebApp.openLink(paymentUrl)` to redirect users to an external mobile browser for completing transactions.
4. **Phone Number Policy**: Eitaa App Center guidelines prohibit using phone number verification as the primary authentication flow. Authenticate users via signed `initData` user IDs.
5. **Auxiliary Ecosystem Tools**: Eitaa integrates dedicated ecosystem services, such as **Eitaayar** (`eitaayar.ir`) for channel/group management and automated bot workflows.

---

## 9. Undocumented & Uncertain Features

Based on available developer sources, specific advanced sub-modules have high-level API signatures registered in the main SDK documentation (`/docs/Develop/JsSDK/`), but full method-level parameters require consulting specialized nested reference pages or code samples:

* **BiometricManager Sub-Methods**: Full signatures for `BiometricRequestAccessParams` and `BiometricAuthenticateParams` require checking biometric manager extension docs.
* **Sensor Sample Rates**: Specific polling rate configurations for `Accelerometer`, `DeviceOrientation`, and `Gyroscope` objects depend on hardware platform support (Android WebView vs iOS WKWebView).
* **Extended Safe Area Insets**: Detailed pixel calculations for `SafeAreaInset` and `ContentSafeAreaInset` are exposed via CSS environment variables and property structs detailed in the safe area module docs.

---

## 10. Official Source References & Developer Links

* **Eitaa Developer Documentation Hub**: [https://developer.eitaa.com/](https://developer.eitaa.com/)
* **Quick Start Guide**: [https://developer.eitaa.com/docs/QuickStart/](https://developer.eitaa.com/docs/QuickStart/)
* **JS SDK Specification & Architecture**: [https://developer.eitaa.com/docs/Develop/JsSDK/](https://developer.eitaa.com/docs/Develop/JsSDK/)
* **Official Eitaa JS SDK File CDN**: `https://developer.eitaa.com/eitaa-web-app.js`
* **App Registration Bot**: `@myminiapp_app` inside the Eitaa app ([https://eitaa.com/myminiapp_app](https://eitaa.com/myminiapp_app))
* **Eitaa Mini App Terms & Publishing Rules**: [https://eitaa.com/pg/terms/mini-apps](https://eitaa.com/pg/terms/mini-apps)
* **Phone Number Integration Sample (GitHub)**: [https://github.com/eitaa/front-samples/blob/main/get-phone.md](https://github.com/eitaa/front-samples/blob/main/get-phone.md)
* **Eitaayar Automation Assistant**: [https://eitaayar.ir/](https://eitaayar.ir/)
