/**
 * Email sender utility for Prestige Computers
 * Supports real SMTP transport or graceful development mock logger
 */
const sendEmail = async ({ to, subject, text, html, otp }) => {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_EMAIL || process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
  const port = process.env.SMTP_PORT || 587;

  console.log(`\n========================================`);
  console.log(`📧 [EMAIL NOTIFICATION] To: ${to}`);
  console.log(`📌 Subject: ${subject}`);
  if (otp) {
    console.log(`🔑 Verification / Reset Code: ${otp}`);
  }
  console.log(`========================================\n`);

  if (host && user && pass) {
    try {
      let nodemailer;
      try {
        nodemailer = require('nodemailer');
      } catch {
        console.warn('Nodemailer package not installed. Running in mock email mode.');
        return { sent: true, mock: true };
      }

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port == 465,
        auth: { user, pass },
      });

      const info = await transporter.sendMail({
        from: `"${process.env.FROM_NAME || 'Prestige Computers'}" <${user}>`,
        to,
        subject,
        text,
        html,
      });

      console.log('Real email dispatched successfully! ID:', info.messageId);
      return { sent: true, messageId: info.messageId };
    } catch (err) {
      console.error('SMTP email sending failed:', err.message);
      return { sent: false, error: err.message };
    }
  }

  return { sent: true, mock: true };
};

module.exports = sendEmail;
