<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Services;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Receptions\Services\DepotAccess;
use App\Shared\Support\AuditContext;
use LogicException;

/**
 * Le contexte d'une requête mobile, posé par `mobile.context` : compte,
 * appartenance, appareil, permissions. Dépôts et fiche chauffeur sont lus
 * côté serveur, jamais reçus de l'application.
 */
final class CurrentMobileContext
{
    private ?OrganizationUser $membership = null;

    private ?MobileDevice $device = null;

    /** @var list<string> */
    private array $permissions = [];

    /** @var list<string>|null */
    private ?array $depotIds = null;

    private Driver|false|null $driver = null;

    public function __construct(private readonly DepotAccess $depots) {}

    /**
     * @param  list<string>  $permissions
     */
    public function set(OrganizationUser $membership, MobileDevice $device, array $permissions): void
    {
        $this->membership = $membership;
        $this->device = $device;
        $this->permissions = $permissions;
        $this->depotIds = null;
        $this->driver = null;
    }

    public function user(): User
    {
        return $this->membership()->user;
    }

    public function organizationId(): string
    {
        return $this->membership()->organization_id;
    }

    /** L'organisation si un appareil est résolu, `null` sinon (référentiels servis hors requête mobile, installation). */
    public function resolvedOrganizationId(): ?string
    {
        return $this->membership?->organization_id;
    }

    public function membership(): OrganizationUser
    {
        return $this->membership ?? throw new LogicException('Contexte mobile non résolu.');
    }

    public function device(): MobileDevice
    {
        return $this->device ?? throw new LogicException('Contexte mobile non résolu.');
    }

    /** Qui agit, pour l'audit des Actions métier appliquées depuis l'appareil. */
    public function auditContext(): AuditContext
    {
        return new AuditContext($this->organizationId(), $this->user(), request()->ip());
    }

    public function can(string $permission): bool
    {
        return in_array($permission, $this->permissions, true);
    }

    /**
     * @return list<string>
     */
    public function depotIds(): array
    {
        if (! $this->can(MobileAccess::DEPOT)) {
            return [];
        }

        return $this->depotIds ??= $this->depots->depotIdsFor($this->user(), $this->organizationId());
    }

    /** La fiche qui ouvre l'espace chauffeur : une fiche non active n'y donne plus rien. */
    public function driver(): ?Driver
    {
        $driver = $this->returningDriver();

        return $driver !== null && in_array((string) $driver->status, (array) config('mobile_security.driver_active_statuses'), true) ? $driver : null;
    }

    /**
     * La fiche quel que soit son statut, pour le seul retour d'un colis (déchargement, fin de déchargement, restitution) :
     * un colis physique dans un camion doit pouvoir revenir, même si le chauffeur vient d'être désactivé.
     */
    public function returningDriver(): ?Driver
    {
        if (! $this->can(MobileAccess::DRIVER)) {
            return null;
        }

        if ($this->driver === null) {
            $this->driver = Driver::where('organization_id', $this->organizationId())->where('user_id', $this->user()->id)->first() ?? false;
        }

        return $this->driver === false ? null : $this->driver;
    }

    /**
     * @return list<string>
     */
    public function spaces(): array
    {
        return array_values(array_filter([
            $this->depotIds() !== [] ? 'depot' : null,
            $this->driver() !== null ? 'driver' : null,
        ]));
    }
}
