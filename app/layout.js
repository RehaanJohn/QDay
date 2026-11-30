export const metadata = {
  title: "QDay",
  description: "QDay web application",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
