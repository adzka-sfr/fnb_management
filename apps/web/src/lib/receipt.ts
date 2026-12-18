import type { ReceiptDesign } from './types';

export const DEFAULT_RECEIPT: ReceiptDesign = {
  paper: '58', font: 'mono', fontSize: 'md', align: 'center', showLogo: false, logoUrl: null, showName: true, headerNote: '',
  showAddress: true, showPhone: true, showOrderNo: true, showDateTime: true, showCashier: true, showOrderType: true,
  showModifiers: true, showNotes: true, showPayment: true, footer: 'Terima kasih, sampai jumpa lagi!',
};
