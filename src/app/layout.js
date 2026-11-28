import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata = {
  title: "My IDE",
  description: "A learning platform for Artificial Intelligence, Cyber Security and Software Development.",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/apple-icon.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <link rel="icon" href="/icon.png?v=5" type="image/png" />
        <link rel="shortcut icon" href="/icon.png?v=5" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-icon.png?v=5" />
        {/* Brand Fonts: Fraunces (Heading) · Libre Baskerville (Heading Alt) · DM Sans (Body + CTA) */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Libre+Baskerville:wght@400;700&family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,700;1,9..40,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning>
        <Navbar />
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 'calc(100vh - 70px)' }}>
          {children}
        </main>
      </body>
    </html>
  );
}
