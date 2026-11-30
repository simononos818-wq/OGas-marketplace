import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'OGas Walk-in Receipt',
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
};

export default function WalkInReceiptLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
