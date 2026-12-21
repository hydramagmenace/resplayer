import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "RespLayer Cloud API",
  description: "Client-side API & page override sync backend service.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily:
            'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          backgroundColor: "#FAF9F7",
          color: "#18181B",
        }}
      >
        {children}
      </body>
    </html>
  );
}
