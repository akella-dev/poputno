"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { AvatarPicker } from "@/components/me/avatar-picker";
import { Button } from "@/components/ui/button";
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, ApiError, useErrorText } from "@/lib/api";
import { PREF_OPTIONS, useFormat } from "@/lib/format";
import { useMe } from "@/lib/session";
import type { Me, Prefs } from "@/lib/types";

export default function ProfilePage() {
    const { data: me } = useMe();
    if (!me) return <Skeleton className="h-96 rounded-2xl" />;
    return <ProfileForm key={me.id} me={me} />;
}

function ProfileForm({ me }: { me: Me }) {
    const t = useTranslations("myProfile");
    const f = useFormat();
    const errorText = useErrorText();
    const client = useQueryClient();
    const [name, setName] = useState(me.name);
    const [phone, setPhone] = useState(me.phone ?? "");
    const [bio, setBio] = useState(me.bio ?? "");
    const [birthYear, setBirthYear] = useState(
        me.birth_year ? String(me.birth_year) : "",
    );
    const [prefs, setPrefs] = useState<Prefs>(me.prefs);
    const [contacts, setContacts] = useState(me.trusted_contacts);

    const save = useMutation({
        mutationFn: () =>
            api<{ user: Me }>("/me", {
                method: "PATCH",
                body: {
                    name,
                    phone: phone || null,
                    bio: bio || null,
                    birth_year: birthYear ? Number(birthYear) : null,
                    prefs,
                    trusted_contacts: contacts.filter((c) => c.name || c.email),
                },
            }),
        onSuccess: ({ user }) => {
            client.setQueryData(["me"], user);
            toast.success(t("saved"));
        },
        onError: (e) =>
            !(e instanceof ApiError && e.status === 422) &&
            toast.error(errorText(e)),
    });
    const fields = save.error instanceof ApiError ? save.error.fields : {};

    return (
        <form
            className="grid gap-6 lg:grid-cols-2"
            onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
            }}
        >
            <div className="flex flex-col gap-5 rounded-2xl border border-border/60 bg-card/50 p-5">
                <AvatarPicker me={me} />
                <h2 className="font-medium">{t("about")}</h2>
                <FieldGroup>
                    <Field data-invalid={!!fields.name || undefined}>
                        <FieldLabel>{t("name")}</FieldLabel>
                        <Input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            aria-invalid={!!fields.name}
                        />
                        {fields.name && <FieldError>{fields.name}</FieldError>}
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field data-invalid={!!fields.phone || undefined}>
                            <FieldLabel>{t("phone")}</FieldLabel>
                            <Input
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                placeholder="+7 900 000-00-00"
                                aria-invalid={!!fields.phone}
                            />
                            {fields.phone ? (
                                <FieldError>{fields.phone}</FieldError>
                            ) : (
                                <FieldDescription>
                                    {t("phoneHint")}
                                </FieldDescription>
                            )}
                        </Field>
                        <Field data-invalid={!!fields.birth_year || undefined}>
                            <FieldLabel>{t("birthYear")}</FieldLabel>
                            <Input
                                inputMode="numeric"
                                value={birthYear}
                                onChange={(e) => setBirthYear(e.target.value)}
                                aria-invalid={!!fields.birth_year}
                            />
                            {fields.birth_year && (
                                <FieldError>{fields.birth_year}</FieldError>
                            )}
                        </Field>
                    </div>
                    <Field>
                        <FieldLabel>{t("bio")}</FieldLabel>
                        <Textarea
                            rows={3}
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            placeholder={t("bioPlaceholder")}
                        />
                    </Field>
                </FieldGroup>
                <h2 className="font-medium">{t("onTrip")}</h2>
                {(
                    Object.keys(PREF_OPTIONS) as (keyof typeof PREF_OPTIONS)[]
                ).map((key) => (
                    <ToggleGroup
                        key={key}
                        type="single"
                        variant="outline"
                        size="sm"
                        value={prefs[key] ?? ""}
                        onValueChange={(v) =>
                            setPrefs({ ...prefs, [key]: v || undefined })
                        }
                        className="flex-wrap justify-start"
                    >
                        {PREF_OPTIONS[key].map((value) => (
                            <ToggleGroupItem key={value} value={value}>
                                {f.pref(key, value)}
                            </ToggleGroupItem>
                        ))}
                    </ToggleGroup>
                ))}
            </div>

            <div className="flex flex-col gap-5 rounded-2xl border border-border/60 bg-card/50 p-5">
                <h2 className="flex items-center gap-2 font-medium">
                    <ShieldAlert className="size-4 text-brand-3" />
                    {t("contacts")}
                </h2>
                <p className="text-sm text-muted-foreground">
                    {t("contactsHint")}
                </p>
                {contacts.map((c, i) => (
                    <div
                        key={i}
                        className="grid grid-cols-[1fr_1fr_auto] gap-2"
                    >
                        <Input
                            placeholder={t("name")}
                            value={c.name}
                            onChange={(e) =>
                                setContacts(
                                    contacts.map((x, j) =>
                                        j === i
                                            ? { ...x, name: e.target.value }
                                            : x,
                                    ),
                                )
                            }
                        />
                        <Input
                            placeholder="email"
                            type="email"
                            value={c.email}
                            aria-invalid={!!fields[`trusted_contacts.${i}`]}
                            onChange={(e) =>
                                setContacts(
                                    contacts.map((x, j) =>
                                        j === i
                                            ? { ...x, email: e.target.value }
                                            : x,
                                    ),
                                )
                            }
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("removeContact")}
                            onClick={() =>
                                setContacts(contacts.filter((_, j) => j !== i))
                            }
                        >
                            <Trash2 />
                        </Button>
                        {fields[`trusted_contacts.${i}`] && (
                            <p className="col-span-3 text-xs text-destructive">
                                {fields[`trusted_contacts.${i}`]}
                            </p>
                        )}
                    </div>
                ))}
                {contacts.length < 3 && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-fit"
                        onClick={() =>
                            setContacts([...contacts, { name: "", email: "" }])
                        }
                    >
                        <Plus data-icon="inline-start" />
                        {t("addContact")}
                    </Button>
                )}
                <div className="mt-auto flex justify-end">
                    <Button type="submit" disabled={save.isPending}>
                        {save.isPending && <Spinner data-icon="inline-start" />}
                        {t("save")}
                    </Button>
                </div>
            </div>
        </form>
    );
}
