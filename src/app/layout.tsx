import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { ThemeProvider } from '@/components/layout/ThemeProvider'
import { Toaster } from 'sonner'
import './globals.css'

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] })

export const metadata: Metadata = {
  // Link önizləməsi (opengraph-image.png, twitter-image.png) tam URL tələb edir
  metadataBase: new URL('https://grcell.com'),
  openGraph: {
    type: 'website',
    siteName: 'GRCell',
    title: 'GRCell — Integrated Risk Management',
    description: 'Risk, incident, compliance, audit and vendor risk management in one platform.',
    url: 'https://grcell.com',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'GRCell — Integrated Risk Management',
    description: 'Risk, incident, compliance, audit and vendor risk management in one platform.',
  },
  title: {
    template: '%s | GRCell IRM',
    default: 'GRCell — Integrated Risk Management',
  },
  description:
    'Enterprise-grade Integrated Risk Management for small and medium businesses. Manage risks, incidents, compliance, audits and vendor risk in one platform.',
  keywords: ['IRM', 'risk management', 'compliance', 'ISO 27001', 'SOC2', 'incident management'],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full`}>
      <body className="h-full antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          forcedTheme="light"
          enableSystem={false}
        >
          {children}
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: 'var(--card)',
                border: '1px solid var(--border)',
                color: 'var(--foreground)',
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  )
}

