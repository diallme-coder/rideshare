# Ensemble — covoiturage en Guinée

Un tableau de trajets communautaire : les conducteurs publient leurs places disponibles et les voyageurs recherchent un trajet puis les contactent directement par téléphone.

## Démarrage

Avec Node.js 18 ou plus récent :

```sh
npm start
```

Ouvrir http://localhost:3000. Le port peut être configuré avec `PORT`. Les annonces sont stockées sur le serveur dans `data/rides.json` (ou dans le chemin indiqué par `RIDES_FILE`). Ce fichier doit être conservé entre les redémarrages et accessible en écriture. Les trajets passés ne sont plus affichés.

Pour exécuter les tests : `npm test`.

Cette première version ne gère ni comptes, ni vérification d'identité, ni réservation ou paiement. Les numéros de téléphone publiés sont visibles par tous ; les utilisateurs doivent confirmer les détails et prendre les précautions habituelles avant de voyager. Le stockage local est prévu pour une seule instance du serveur, pas pour un déploiement distribué.
