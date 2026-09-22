import { notFound } from "next/navigation";

// Неизвестный путь внутри языка → `[locale]/not-found.tsx` с шапкой и
// переводом, а не голая страница Next.
export default function CatchAll() {
    notFound();
}
