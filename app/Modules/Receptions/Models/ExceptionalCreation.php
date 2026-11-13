<?php

declare(strict_types=1);

namespace App\Modules\Receptions\Models;

use App\Modules\Identity\Models\User;
use App\Modules\Receptions\Enums\ExceptionalCreationKind;
use App\Shared\Database\Concerns\HasUlid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

/**
 * La trace d'une création exceptionnelle (écart 4) : quoi (`kind`, sujet), dans
 * quelle réception, pourquoi (motif obligatoire), par qui, et le cas échéant le
 * transport entrant ou le colis inconnu signalé qu'elle résout. Écrite une fois,
 * jamais modifiée.
 */
class ExceptionalCreation extends Model
{
    use HasUlid;

    protected $keyType = 'string';

    public $incrementing = false;

    /** @var list<string> */
    protected $guarded = ['id'];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'kind' => ExceptionalCreationKind::class,
            'incoming_transport' => 'array',
            'details' => 'array',
        ];
    }

    /**
     * @return MorphTo<Model, $this>
     */
    public function subject(): MorphTo
    {
        return $this->morphTo('subject');
    }

    /**
     * @return BelongsTo<Reception, $this>
     */
    public function reception(): BelongsTo
    {
        return $this->belongsTo(Reception::class, 'reception_id');
    }

    /**
     * @return BelongsTo<ReceptionException, $this>
     */
    public function receptionException(): BelongsTo
    {
        return $this->belongsTo(ReceptionException::class, 'reception_exception_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
