const getEnv = (key: string): string => {
  if (typeof import.meta !== 'undefined' && (import.meta as any).env?.[key]) {
    return (import.meta as any).env[key];
  }
  if (typeof process !== 'undefined' && process.env?.[key]) {
    return process.env[key] || '';
  }
  return '';
};

export const companyConfig = {
  name: 'Interconsult DI Okorokwo Nkiruka',
  businessType: 'Sole Proprietor',
  registrationNumber: getEnv('COMPANY_REG_NUMBER'),
  address: 'Nigeria',
  email: 'info@floodgateautomation.com',
  
  bank: {
    name: 'Revolut Bank UAB',
    iban: 'LT39 3250 0376 9399 5279',
    swift: 'REVOLT21',
    correspondentSwift: 'CHASDEFX',
    address: 'Konstitucijos ave. 21B, 08130, Vilnius, Lithuania',
    accountType: 'Sole Proprietor',
  },

  platform: {
    name: 'DIL Trade Bridge',
    url: 'https://diltradebridge.com',
    supportEmail: 'support@diltradebridge.com',
  },

  stripe: {
    secretKey: getEnv('STRIPE_SECRET_KEY'),
    publishableKey: getEnv('STRIPE_PUBLISHABLE_KEY'),
    webhookSecret: getEnv('STRIPE_WEBHOOK_SECRET'),
  },

  paystack: {
    secretKey: getEnv('PAYSTACK_SECRET_KEY'),
    publicKey: getEnv('PAYSTACK_PUBLIC_KEY'),
    webhookSecret: getEnv('PAYSTACK_WEBHOOK_SECRET'),
  },

  commission: {
    standard: 0.025,
    premium: 0.02,
    enterprise: 0.015,
  },

  escrow: {
    releaseDays: 1,
    disputeDays: 7,
  },
};

export const getCompanyBankDetails = () => ({
  bankName: companyConfig.bank.name,
  iban: companyConfig.bank.iban,
  swift: companyConfig.bank.swift,
  correspondentSwift: companyConfig.bank.correspondentSwift,
  accountName: companyConfig.name,
  accountType: companyConfig.bank.accountType,
  reference: `DIL-${Date.now().toString(36).toUpperCase()}`,
});
