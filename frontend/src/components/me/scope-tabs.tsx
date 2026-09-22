"use client";

import { useTranslations } from "next-intl";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function ScopeTabs({
    value,
    onChange,
}: {
    value: "upcoming" | "past";
    onChange: (v: "upcoming" | "past") => void;
}) {
    const t = useTranslations("scope");
    return (
        <Tabs
            value={value}
            onValueChange={(v) => onChange(v as "upcoming" | "past")}
        >
            <TabsList>
                <TabsTrigger value="upcoming">{t("upcoming")}</TabsTrigger>
                <TabsTrigger value="past">{t("past")}</TabsTrigger>
            </TabsList>
        </Tabs>
    );
}
