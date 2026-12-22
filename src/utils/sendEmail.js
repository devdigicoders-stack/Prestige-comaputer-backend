/**
 * Email sender utility for Prestige Computers
 * Supports real SMTP transport or graceful development mock logger
 */
const sendEmail = async ({ to, subject, text, html, otp }) => {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_EMAIL || process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
  const port = process.env.SMTP_PORT || 587;

  if (host && user && pass) {
    try {
      let nodemailer;
      try {
        nodemailer = require('nodemailer');
      } catch {
        console.error('Nodemailer package not installed.');
        return { sent: false, error: 'Nodemailer package not installed' };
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

  console.warn(`Email skipped: SMTP is not configured for ${to}`);
  return { sent: false, mock: true, error: 'SMTP not configured' };
};

module.exports = sendEmail;
