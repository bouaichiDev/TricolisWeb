<?php

declare(strict_types=1);

namespace App\Policies;

/** Indisponibilités : mêmes droits que les horaires de travail (`resources.availability.view|manage`). */
class ResourceUnavailabilityPolicy extends ResourceWorkSchedulePolicy {}
