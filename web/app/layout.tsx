import './globals.css';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'Duga Confidential: encrypted prediction markets on BNB Chain',
  description: 'Prediction markets where your side and size stay FHE-encrypted until resolution. Zama Protocol on BSC testnet.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
