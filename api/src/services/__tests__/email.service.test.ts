/**
 * Renders the real templates through the real CSS inliner; only the SMTP
 * transport is replaced, so no mail leaves the machine.
 */
import nodemailer from 'nodemailer';
import { config } from '../../config';
import { initEmailService, sendTemplatedEmail } from '../email.service';

jest.mock('nodemailer');

const sendMail = jest.fn().mockResolvedValue({ messageId: 'test' });

describe('sendTemplatedEmail', () => {
  const originalHost = config.smtp.host;

  beforeAll(async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    config.smtp.host = 'smtp.test';
    (nodemailer.createTransport as jest.Mock).mockReturnValue({
      verify: jest.fn().mockResolvedValue(true),
      sendMail,
    });
    await initEmailService();
    await sendTemplatedEmail({
      to: 'spieler@example.org',
      template: 'magic-link',
      variables: { link: 'https://example.org/login?token=abc', expiresInMinutes: 15 },
    });
  });

  afterAll(() => {
    config.smtp.host = originalHost;
    jest.restoreAllMocks();
  });

  it('inlines the shared styles', () => {
    expect(sendMail.mock.calls[0][0].html).toMatch(/class="email-wordmark" style="[^"]*font-family:/);
  });

  it('keeps the fixed card width for Outlook, which ignores max-width', () => {
    const card = sendMail.mock.calls[0][0].html.match(/<table[^>]*class="email-card"[^>]*>/)?.[0];
    expect(card).toContain('width="560"');
  });
});
