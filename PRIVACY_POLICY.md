# Privacy Policy for Shufflr

Last updated: February 27, 2026

Shufflr ("we", "our", or "the App") is a local web application designed to help you view and shuffle your Pinterest boards. Your privacy is important to us. This Privacy Policy explains how we handle your information when you use our App.

### 1. Information We Collect
Shufflr interacts with the Pinterest API to provide its core functionality. We do not collect, store, or transmit any of your personal data to our own servers.

- **Pinterest Account Data**: When you connect your Pinterest account, we receive an OAuth access token. This token allows the App to read your boards and pins.
- **Board Content**: We fetch the images, titles, and descriptions of the pins within the boards you select for the purpose of displaying them in the masonry layout.

### 2. How We Use Your Information
The information accessed through the Pinterest API is used solely for the following purposes:
- To display your Pinterest boards in a dropdown for selection.
- To retrieve and display pins in a masonry grid.
- To enable the "Shuffle" functionality to randomise the order of your pins locally in your browser.

### 3. Data Storage
- **Local Session**: The Pinterest access token is stored temporarily in your local server session (`express-session`). It is not stored in a persistent database.
- **No Third-Party Transmission**: We do not sell, trade, or otherwise transfer your information to any third parties. All data processing for the shuffle functionality happens locally on your machine.

### 4. Third-Party Services
This App uses the Pinterest API. By using Shufflr, you are also bound by Pinterest’s Terms of Service and Privacy Policy. We encourage you to review their policies at [Pinterest Privacy Policy](https://policy.pinterest.com/en/privacy-policy).

### 5. Revoking Access
You can revoke Shufflr's access to your Pinterest account at any time through your Pinterest account settings under "Apps". Logging out of the App will also clear the active session and access token from the local server.

### 6. Changes to This Policy
We may update this Privacy Policy from time to time. Any changes will be reflected in a new "Last updated" date at the top of this document.

### 7. Contact Us
If you have any questions about this Privacy Policy, you can reach out via the source repository or contact the developer directly.
