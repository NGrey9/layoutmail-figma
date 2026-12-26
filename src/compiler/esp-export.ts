import type { CompileResult } from './ir.js';

export type EspTarget = 'klaviyo' | 'mailchimp' | 'resend' | 'brevo';

export interface EspExportPayload {
  provider: EspTarget;
  filename: string;
  mimeType: string;
  endpointHint: string;
  payload: string;
  notes: string;
}

export interface PricingTier {
  id: 'free' | 'solo' | 'agency';
  name: string;
  monthlyUsd: number;
  annualUsd: number;
  seats: string;
  exportsPerMonth: number | 'unlimited';
  highlights: string[];
}

export const LAYOUTMAIL_PRICING_TIERS: PricingTier[] = [
  {
    id: 'free',
    name: 'Free Core',
    monthlyUsd: 0,
    annualUsd: 0,
    seats: '1 designer',
    exportsPerMonth: 3,
    highlights: [
      '100% offline Figma Community plugin (networkAccess: none)',
      'Native Figma Auto-Layout compiler (HTML, MJML, React Email)',
      'Unlimited Pre-Flight Linter & Desktop/Mobile/Dark Mode Preview',
      '3 code exports per month',
    ],
  },
  {
    id: 'solo',
    name: 'Solo Pro',
    monthlyUsd: 15,
    annualUsd: 99,
    seats: '1 designer',
    exportsPerMonth: 'unlimited',
    highlights: [
      'Unlimited Outlook MSO/VML HTML, MJML & React Email exports',
      '1-click Klaviyo, Mailchimp, Resend & Brevo export payloads',
      '70% cheaper than Emailify ($49/user/mo)',
      'Polar.sh instant license key + 14-day refund guarantee',
    ],
  },
  {
    id: 'agency',
    name: 'Agency Flat',
    monthlyUsd: 39,
    annualUsd: 299,
    seats: 'Unlimited seats & client brands',
    exportsPerMonth: 'unlimited',
    highlights: [
      'Unlimited designers & client workspaces — flat price, zero per-seat tax',
      '84% cheaper than 5 Emailify seats ($245/mo)',
      'Priority agency support & batch template export',
      'Global VAT/Sales Tax handled automatically via Polar.sh MoR',
    ],
  },
];

/**
 * Generates ready-to-import ESP API JSON / SDK payloads from a compiled email.
 */
export function buildEspExportPayload(result: CompileResult, provider: EspTarget): EspExportPayload {
  const safeSlug = result.ir.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'layoutmail-template';

  switch (provider) {
    case 'klaviyo':
      return {
        provider: 'klaviyo',
        filename: `${safeSlug}.klaviyo.json`,
        mimeType: 'application/json',
        endpointHint: 'POST https://a.klaviyo.com/api/templates/',
        payload: JSON.stringify(
          {
            data: {
              type: 'template',
              attributes: {
                name: result.ir.title,
                editor_type: 'CODE',
                html: result.html,
                text: result.ir.preheader || result.ir.title,
              },
            },
          },
          null,
          2
        ),
        notes: 'Ready for Klaviyo Templates API (revision 2024-10-15+) or paste HTML directly into Klaviyo Custom HTML editor.',
      };

    case 'mailchimp':
      return {
        provider: 'mailchimp',
        filename: `${safeSlug}.mailchimp.json`,
        mimeType: 'application/json',
        endpointHint: 'POST https://<dc>.api.mailchimp.com/3.0/templates',
        payload: JSON.stringify(
          {
            name: result.ir.title,
            html: result.html,
          },
          null,
          2
        ),
        notes: 'Use with Mailchimp Marketing API /3.0/templates or upload HTML in Code Your Own.',
      };

    case 'resend':
      return {
        provider: 'resend',
        filename: `${safeSlug}.resend.tsx`,
        mimeType: 'text/plain',
        endpointHint: 'resend.emails.send({ from, to, subject, react: <Template /> })',
        payload: result.reactEmailTsx,
        notes: 'Drop directly into your Next.js / Node.js Resend emails/ folder with @react-email/components.',
      };

    case 'brevo':
      return {
        provider: 'brevo',
        filename: `${safeSlug}.brevo.json`,
        mimeType: 'application/json',
        endpointHint: 'POST https://api.brevo.com/v3/smtp/templates',
        payload: JSON.stringify(
          {
            templateName: result.ir.title,
            subject: result.ir.title,
            htmlContent: result.html,
            isActive: true,
          },
          null,
          2
        ),
        notes: 'Ready for Brevo Transactional/Campaign Templates API.',
      };
  }
}
