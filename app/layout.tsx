import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'REIDAR — Music Financial Infrastructure', description: 'AI-native financial infrastructure for the music industry.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
