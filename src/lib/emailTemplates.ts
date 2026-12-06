export function approvalTemplate(
  name: string, 
  id: string, 
  role: string, 
  ageGroup: string, 
  qrUrl: string
): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KDCA Registration Approved</title>
  <style>
    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      background-color: #f7f7f7;
      color: #333333;
      margin: 0;
      padding: 0;
    }
    .container {
      max-width: 600px;
      margin: 20px auto;
      background-color: #ffffff;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 15px rgba(0,0,0,0.05);
      border: 1px solid #e0e0e0;
    }
    .header {
      background-color: #3D0009;
      padding: 30px 20px;
      text-align: center;
      border-bottom: 4px solid #C9A84C;
    }
    .header h1 {
      color: #ffffff;
      margin: 0;
      font-size: 24px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    .header p {
      color: #C9A84C;
      margin: 5px 0 0 0;
      font-size: 14px;
      letter-spacing: 1px;
    }
    .content {
      padding: 40px 30px;
      line-height: 1.6;
    }
    .content h2 {
      color: #3D0009;
      margin-top: 0;
      font-size: 20px;
    }
    .player-details {
      background-color: #fcf8f2;
      border-left: 4px solid #C9A84C;
      padding: 20px;
      margin: 25px 0;
      border-radius: 0 6px 6px 0;
    }
    .player-details table {
      width: 100%;
      border-collapse: collapse;
    }
    .player-details td {
      padding: 6px 0;
      font-size: 15px;
    }
    .player-details td.label {
      font-weight: bold;
      color: #3D0009;
      width: 120px;
    }
    .qr-section {
      text-align: center;
      margin: 35px 0;
      padding: 20px;
      border: 1px dashed #C9A84C;
      background-color: #fafafa;
      border-radius: 8px;
    }
    .qr-code {
      max-width: 200px;
      height: auto;
      display: block;
      margin: 15px auto;
      border: 3px solid #3D0009;
      border-radius: 6px;
    }
    .footer {
      background-color: #f1f1f1;
      padding: 20px;
      text-align: center;
      font-size: 12px;
      color: #777777;
      border-top: 1px solid #e0e0e0;
    }
    .footer a {
      color: #3D0009;
      text-decoration: none;
      font-weight: bold;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>KDCA Platform</h1>
      <p>New Khammam District Cricket Association</p>
    </div>
    <div class="content">
      <h2>Congratulations, ${name}!</h2>
      <p>We are pleased to inform you that your player registration with the <strong>New Khammam District Cricket Association (KDCA)</strong> has been approved.</p>
      <p>Below are your official registration details. You are now officially recognized in the KDCA player roster.</p>
      
      <div class="player-details">
        <table>
          <tr>
            <td class="label">Player ID:</td>
            <td><strong>${id}</strong></td>
          </tr>
          <tr>
            <td class="label">Role:</td>
            <td>${role.charAt(0).toUpperCase() + role.slice(1)}</td>
          </tr>
          <tr>
            <td class="label">Age Group:</td>
            <td>${ageGroup}</td>
          </tr>
        </table>
      </div>

      <div class="qr-section">
        <p style="margin: 0; font-weight: bold; color: #3D0009;">YOUR DIGITAL PLAYER PASS</p>
        <p style="margin: 5px 0 15px 0; font-size: 13px; color: #666;">Scan at official selection matches and training sessions.</p>
        <img class="qr-code" src="${qrUrl}" alt="KDCA Player QR Pass" />
      </div>

      <p>Please carry this QR pass (either printed or on your mobile device) to all official selection trials, nets, and KDCA tournaments.</p>
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} New Khammam District Cricket Association. All rights reserved.</p>
      <p><a href="https://kdca.org.in">kdca.org.in</a> | Official Player Portal</p>
    </div>
  </div>
</body>
</html>
  `.trim()
}

export function rejectionTemplate(
  name: string, 
  reason: string, 
  reregisterLink: string
): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KDCA Registration Update</title>
  <style>
    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      background-color: #f7f7f7;
      color: #333333;
      margin: 0;
      padding: 0;
    }
    .container {
      max-width: 600px;
      margin: 20px auto;
      background-color: #ffffff;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 15px rgba(0,0,0,0.05);
      border: 1px solid #e0e0e0;
    }
    .header {
      background-color: #3D0009;
      padding: 30px 20px;
      text-align: center;
      border-bottom: 4px solid #C9A84C;
    }
    .header h1 {
      color: #ffffff;
      margin: 0;
      font-size: 24px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    .header p {
      color: #C9A84C;
      margin: 5px 0 0 0;
      font-size: 14px;
      letter-spacing: 1px;
    }
    .content {
      padding: 40px 30px;
      line-height: 1.6;
    }
    .content h2 {
      color: #3D0009;
      margin-top: 0;
      font-size: 20px;
    }
    .reason-box {
      background-color: #fff5f5;
      border-left: 4px solid #cc0000;
      padding: 20px;
      margin: 25px 0;
      border-radius: 0 6px 6px 0;
      font-size: 15px;
    }
    .btn-container {
      text-align: center;
      margin: 35px 0;
    }
    .btn {
      background-color: #3D0009;
      color: #ffffff !important;
      padding: 14px 28px;
      text-decoration: none;
      font-weight: bold;
      border-radius: 6px;
      border: 2px solid #C9A84C;
      display: inline-block;
      box-shadow: 0 4px 10px rgba(0,0,0,0.1);
      transition: all 0.2s;
    }
    .footer {
      background-color: #f1f1f1;
      padding: 20px;
      text-align: center;
      font-size: 12px;
      color: #777777;
      border-top: 1px solid #e0e0e0;
    }
    .footer a {
      color: #3D0009;
      text-decoration: none;
      font-weight: bold;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>KDCA Platform</h1>
      <p>New Khammam District Cricket Association</p>
    </div>
    <div class="content">
      <h2>Dear ${name},</h2>
      <p>Thank you for submitting your player registration to the <strong>New Khammam District Cricket Association (KDCA)</strong>.</p>
      <p>Upon reviewing your submitted details and uploaded documentation, we regret to inform you that your registration could not be approved at this time due to the following reason:</p>
      
      <div class="reason-box">
        <strong>Rejection Reason:</strong>
        <p style="margin: 5px 0 0 0; color: #cc0000;">${reason}</p>
      </div>

      <p>You are welcome to submit a fresh registration with corrected details and updated supporting documents. Please click the button below to register again.</p>

      <div class="btn-container">
        <a class="btn" href="${reregisterLink}">Submit New Registration</a>
      </div>

      <p>For any queries or further assistance, please contact the KDCA administration desk.</p>
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} New Khammam District Cricket Association. All rights reserved.</p>
      <p><a href="https://kdca.org.in">kdca.org.in</a> | Official Player Portal</p>
    </div>
  </div>
</body>
</html>
  `.trim()
}

export function campApprovalTemplate(
  name: string, 
  id: string, 
  qrUrl: string
): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>KDCA Elite Training Camp Confirmed</title>
  <style>
    body {
      font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
      background-color: #f7f7f7;
      color: #333333;
      margin: 0;
      padding: 0;
    }
    .container {
      max-width: 600px;
      margin: 20px auto;
      background-color: #ffffff;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 4px 15px rgba(0,0,0,0.05);
      border: 1px solid #e0e0e0;
    }
    .header {
      background-color: #3D0009;
      padding: 30px 20px;
      text-align: center;
      border-bottom: 4px solid #C9A84C;
    }
    .header h1 {
      color: #ffffff;
      margin: 0;
      font-size: 24px;
      text-transform: uppercase;
      letter-spacing: 2px;
    }
    .header p {
      color: #C9A84C;
      margin: 5px 0 0 0;
      font-size: 14px;
      letter-spacing: 1px;
    }
    .content {
      padding: 40px 30px;
      line-height: 1.6;
    }
    .content h2 {
      color: #3D0009;
      margin-top: 0;
      font-size: 20px;
    }
    .details {
      background-color: #fcf8f2;
      border-left: 4px solid #C9A84C;
      padding: 20px;
      margin: 25px 0;
      border-radius: 0 6px 6px 0;
    }
    .details table {
      width: 100%;
      border-collapse: collapse;
    }
    .details td {
      padding: 6px 0;
      font-size: 15px;
    }
    .details td.label {
      font-weight: bold;
      color: #3D0009;
      width: 150px;
    }
    .qr-section {
      text-align: center;
      margin: 35px 0;
      padding: 20px;
      border: 1px dashed #C9A84C;
      background-color: #fafafa;
      border-radius: 8px;
    }
    .qr-code {
      max-width: 200px;
      height: auto;
      display: block;
      margin: 15px auto;
      border: 3px solid #3D0009;
      border-radius: 6px;
    }
    .footer {
      background-color: #f1f1f1;
      padding: 20px;
      text-align: center;
      font-size: 12px;
      color: #777777;
      border-top: 1px solid #e0e0e0;
    }
    .footer a {
      color: #3D0009;
      text-decoration: none;
      font-weight: bold;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>KDCA Summer Camp</h1>
      <p>New Khammam District Cricket Association</p>
    </div>
    <div class="content">
      <h2>Welcome to the Elite Training Camp, ${name}!</h2>
      <p>We are delighted to confirm your registration and payment for the <strong>KDCA Elite Summer Training Camp</strong>.</p>
      <p>Below are your registration parameters. Your profile is now set up in our check-in registry.</p>
      
      <div class="details">
        <table>
          <tr>
            <td class="label">Camp Pass ID:</td>
            <td><strong>${id}</strong></td>
          </tr>
          <tr>
            <td class="label">Payment Status:</td>
            <td style="color: #2e7d32; font-weight: bold;">Verified (Paid via Razorpay)</td>
          </tr>
          <tr>
            <td class="label">Schedule:</td>
            <td>Summer 2026 Season</td>
          </tr>
        </table>
      </div>

      <div class="qr-section">
        <p style="margin: 0; font-weight: bold; color: #3D0009;">YOUR DIGITAL CAMP ENTRY PASS</p>
        <p style="margin: 5px 0 15px 0; font-size: 13px; color: #666;">Scan daily at the training facility gate for attendance marking.</p>
        <img class="qr-code" src="${qrUrl}" alt="KDCA Camp QR Pass" />
      </div>

      <p>Please present this QR code (printed or on screen) to the gate supervisor each day upon arriving at the grounds. The system will record your scanned check-in logs immediately.</p>
      <p>Prepare to train hard and elevate your game!</p>
    </div>
    <div class="footer">
      <p>&copy; ${new Date().getFullYear()} New Khammam District Cricket Association. All rights reserved.</p>
      <p><a href="https://kdca.org.in">kdca.org.in</a> | Summer Training Camp</p>
    </div>
  </div>
</body>
</html>
  `.trim()
}
