// SPDX-License-Identifier: AGPL-3.0-or-later
// Credentials are entered only on the temporary setup server, never on the reader.
CrossPoint.registerPlugin((container) => {
  container.innerHTML =
    '<h2>InoInk</h2>' +
    '<p>On this same computer, start the one-time setup command in a terminal:</p>' +
    '<p><code>inoink-crosspoint setup --data DIR</code></p>' +
    '<p>Wait until setup is running successfully, then sign in. Confirm the code shown on the setup page in that terminal. Keep your Inoreader credentials off the reader and SD card.</p>' +
    '<button type="button" class="btn-small btn-add" id="inoink-sign-in">Sign in with Inoreader</button>' +
    '<p id="inoink-status" role="status">After sign-in, follow the setup page’s pairing instructions.</p>' +
    '<p>If the page does not open, allow pop-ups and check that setup is running on this computer. The setup page will report sign-in success or failure.</p>';

  const status = container.querySelector('#inoink-status');
  container.querySelector('#inoink-sign-in').onclick = () => {
    try {
      window.open('http://127.0.0.1:8788/setup', '_blank', 'noopener,noreferrer');
      status.textContent = 'Setup opened if pop-ups are allowed. Complete sign-in on that page; return here after success.';
    } catch (_) {
      status.textContent = 'Could not open setup. Allow pop-ups and verify that setup is running on this computer.';
    }
  };
});
