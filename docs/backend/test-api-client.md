# Tester l’API client Tricolis

## Test automatique

À la racine de TricolisWeb, configure `.env.testing` avec une base MySQL dédiée, par exemple `tricolisweb_test`. Lance cette commande dans PowerShell :

```powershell
php vendor/bin/pest tests/Feature/Integrations/ClientOrderPushTest.php --compact
```

Le test crée une commande avec une livraison et un colis lié, rejoue la requête, lit la commande et vérifie le JSON du webhook après les changements de statut. Il utilise un client de démonstration et simule le serveur destinataire.

## Essai manuel

1. Démarre l’API et le worker avec les commandes de [DEMARRAGE.md](../../DEMARRAGE.md).
2. Dans les intégrations d’un client de test, crée une clé active avec `orders.create` et `orders.view`.
3. Crée une configuration d’import active du même client, au format `json`, avec le type de source `rest_push`. Dans les règles de validation, saisis `{"@actorUserId":"ULID_UTILISATEUR_INTERNE"}` avec l’identifiant d’un utilisateur interne actif de ton organisation.
4. Pour utiliser l’exemple ci-dessous, colle cette correspondance dans la configuration d’import. Le code `DELIVERY` doit exister dans le catalogue des prestations.

```json
{
  "externalReference": "reference",
  "orderDate": {"@source":"created_at","@type":"date"},
  "lines": [{"@each":"lines","articleCode":"sku","name":"label","quantity":{"@source":"qty","@type":"decimal"}}],
  "packages": [{"@each":"packages","key":"key","reference":"reference","barcode":"barcode"}],
  "services": [{
    "serviceCode":{"@value":"DELIVERY"}, "serviceNumber":{"@value":"LIV-1"},
    "sequence":{"@value":1}, "requestedDate":{"@source":"delivery_date","@type":"date"},
    "quantity":{"@value":1}, "unit":{"@value":"commande"},
    "requiredTimeMinutes":{"@value":30}, "remainingTimeMinutes":{"@value":30},
    "weight":{"@value":0}, "volume":{"@value":0}, "packageCount":{"@value":1},
    "recipient":{"firstName":"recipient.first_name","lastName":"recipient.last_name","email":"recipient.email","phone":"recipient.phone","addressLine1":"recipient.street","postalCode":"recipient.zip","city":"recipient.city","country":"recipient.country"},
    "packages":[{"packageKey":{"@value":"P1"}}]
  }]
}
```

Exemple de requêtes pour PowerShell 7.

```powershell
$url = 'http://127.0.0.1:8000/api/v1/client/orders'
$headers = @{ 'X-Api-Key' = (Read-Host 'Clé API de test' -MaskInput); Accept = 'application/json' }
$ref = 'ERP-TEST-' + (Get-Date -Format 'yyyyMMddHHmmss')
$body = @{
  configurationId = Read-Host 'ULID de la configuration import'
  order = @{
    reference = $ref
    created_at = (Get-Date -Format 'yyyy-MM-dd')
    delivery_date = ((Get-Date).AddDays(1).ToString('yyyy-MM-dd'))
    lines = @(@{ sku = 'SKU-1'; label = 'Armoire'; qty = 1 })
    packages = @(@{ key = 'P1'; reference = "$ref-P1"; barcode = "$ref-P1" })
    recipient = @{ first_name = 'Amina'; last_name = 'Test'; email = 'amina@example.test'
      phone = '+41 22 555 01 01'; street = '12 rue du Rhône'; zip = '1204'; city = 'Genève'; country = 'CH' }
  }
} | ConvertTo-Json -Depth 8

$created = Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body
$created.data
(Invoke-RestMethod -Method Post -Uri $url -Headers $headers -ContentType 'application/json' -Body $body).data
(Invoke-RestMethod -Uri "$url/$($created.data.orderId)" -Headers $headers).data
```

Le premier POST renvoie HTTP `201` avec `created`. Le second renvoie `200` avec `skipped_duplicate` et le même `orderId`. Le GET affiche la commande et son colis. Une clé sans `orders.create` reçoit `403`.

## Vérifier le webhook

Sur le même client, crée un export actif **Statut de commande** (`order_status`), au format **JSON**, transport **API REST**, fréquence **À chaque changement de statut** (`on_order_status_changed`). Renseigne une URL HTTPS de test sous ton contrôle qui accepte les POST et renvoie un code `2xx`. Active **Inclure les colis et envoyer les changements de statut des services et colis** (`settings.includePackages`).

Change le statut d’une prestation dans le back-office, puis celui d’un colis via le parcours de chargement ou de livraison. Vérifie l’envoi dans l’historique des exports et le JSON reçu. Rapproche la commande avec `externalReference`. Le JSON contient `services[].status`, `packages[].status` pour le statut global du colis et `services[].packages[].status` pour son statut dans la prestation. Chaque envoi contient l’état courant de la commande.
