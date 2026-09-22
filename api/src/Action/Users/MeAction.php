<?php

declare(strict_types=1);

namespace App\Action\Users;

use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class MeAction
{
    private const array PREF_VALUES = [
        'chat' => ['quiet', 'normal', 'talkative'],
        'music' => ['no', 'quiet', 'yes'],
        'smoking' => ['no', 'yes'],
        'pets' => ['no', 'yes'],
    ];

    public function __construct(private Users $users)
    {
    }

    /** Текущая сессия: для гостя — `{ user: null }` с кодом 200, а не 401. */
    public function session(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::optionalUserId($request);

        return Json::respond($response, ['user' => $userId === null ? null : $this->users->me($userId)]);
    }

    public function get(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $me = $this->users->me(RequireAuth::userId($request)) ?? throw ApiException::unauthorized();

        return Json::respond($response, ['user' => $me]);
    }

    public function update(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $in = Input::body($request);
        // Отсутствие поля и явный null различаются: null очищает значение.
        $body = (array) $request->getParsedBody();
        $fields = [];

        if ($in->has('name')) {
            $fields['name'] = $in->string('name', 2, 60);
        }
        if (array_key_exists('phone', $body)) {
            $phone = $in->optionalString('phone', 20);
            if ($phone !== null && !preg_match('/^\+?[0-9 ()-]{10,20}$/', $phone)) {
                $in->fail('phone', 'profile.phone_format');
            }
            $fields['phone'] = $phone;
        }
        if (array_key_exists('bio', $body)) {
            $fields['bio'] = $in->optionalString('bio', 500);
        }
        if (array_key_exists('birth_year', $body)) {
            $fields['birth_year'] = $in->has('birth_year') ? $in->int('birth_year', 1930, (int) date('Y') - 16) : null;
        }
        if ($in->has('prefs')) {
            $prefs = [];
            foreach ($in->array('prefs') as $key => $value) {
                if (isset(self::PREF_VALUES[$key]) && in_array($value, self::PREF_VALUES[$key], true)) {
                    $prefs[$key] = $value;
                }
            }
            $fields['prefs'] = $prefs;
        }
        if (array_key_exists('trusted_contacts', $body)) {
            $contacts = [];
            foreach (array_slice($in->array('trusted_contacts'), 0, 3) as $i => $contact) {
                $name = is_array($contact) ? trim((string) ($contact['name'] ?? '')) : '';
                $email = is_array($contact) ? mb_strtolower(trim((string) ($contact['email'] ?? ''))) : '';
                if ($name === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                    $in->fail("trusted_contacts.{$i}", 'profile.contact_invalid');
                    continue;
                }
                $contacts[] = ['name' => mb_substr($name, 0, 60), 'email' => $email];
            }
            $fields['trusted_contacts'] = $contacts;
        }
        $in->validate();

        $this->users->update($userId, $fields);

        return Json::respond($response, ['user' => $this->users->me($userId)]);
    }
}
