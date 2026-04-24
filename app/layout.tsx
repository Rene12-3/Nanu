import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Learning Bridge Chatbot",
  description: "A multilingual learning companion for children, parents, and lecturers.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
