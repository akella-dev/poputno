// Настоящий корневой layout — `[locale]/layout.tsx` (там <html lang>). Этот
// нужен Next для `not-found.tsx` на уровне приложения.
export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return children;
}
