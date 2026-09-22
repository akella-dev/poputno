import { Star } from "lucide-react";
import { useTranslations } from "next-intl";

export function Rating({
    value,
    count,
}: {
    value: number | null;
    count?: number;
}) {
    const t = useTranslations("common");
    if (value === null)
        return (
            <span className="text-xs text-muted-foreground">
                {t("newcomer")}
            </span>
        );
    return (
        <span className="inline-flex items-center gap-0.5 text-xs">
            <Star className="size-3 fill-current text-brand" />
            <span className="font-medium">{value.toFixed(1)}</span>
            {count !== undefined && (
                <span className="text-muted-foreground">({count})</span>
            )}
        </span>
    );
}
