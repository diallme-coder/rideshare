# ConakryGo — Wireframes

High-fidelity, clickable versions of every screen are in `web/` (run the API or open any app with `?demo=1`).
The customer and driver screens follow the referenced Dribbble rideshare shot: light map with a green route and
traffic-coloured segments, a green ETA bubble on the pickup, a dark-forest "It's a match!" toast, a white bottom
sheet with **Arriving in 4 min**, vehicle + plate pill, and the three round actions **Your driver · Chat · Safety**.

## Customer — Home
```
┌──────────────────────────────┐
│ [G ConakryGo]          (🔔)  │  ← light map, nearby drivers
│        🚗      🚗            │
│    ═══════ Route Le Prince ═ │
│          ◉ you   🚗          │
│ ┌──────────────────────────┐ │
│ │ ■ Où allez-vous ?  [⏱ Plus tard]│  ← "Plus tard" = reservation
│ └──────────────────────────┘ │
│ (📍 Maison) (📍 Bureau)       │
│ Bonjour, Aïssatou 👋          │
│ ┌──────┐┌──────┐┌──────┐     │
│ │ Moto ││ Taxi ││Confort│    │
│ └──────┘└──────┘└──────┘     │
│ ┌──────┐┌──────┐┌──────┐     │
│ │Colis ││Repas ││Courses│    │
│ └──────┘└──────┘└──────┘     │
│ ▓▓ -50% 1ère course  [Appliquer] (forest card)
│ ▓▓ Solde 125 000 GNF  OM MoMo [+ Recharger] (green gradient)
│ [Accueil] [Activité] [Portefeuille] [Profil]
└──────────────────────────────┘
```

## Customer — Choose a ride (Now / Réserver)
```
┌──────────────────────────────┐
│ (←)  Gamal → Rond-point Bambeto
│        ■                     │
│       ╱ green route          │
│      ◉                       │
├──────────────────────────────┤
│ Choisissez votre course  [Maintenant|⏱ Réserver]
│ ┌ réservation ─────────────┐ │
│ │ (lun 7 déc)(mar 8)(mer 9)…│ │  ← tomorrow → +7 days
│ │ Heure de départ   [08:00▾]│ │
│ │ chauffeur assigné 15 min avant · sans majoration
│ └──────────────────────────┘ │
│ ▣ Moto · 20 min  8,1 km  17 500 GNF  ← selected (green)
│   Taxi · 27 min          31 500 GNF │
│   Confort                45 500 GNF │
│   Tricycle               24 500 GNF │
│ ─────────────────────────────│
│ [OM] Orange Money  Promo ?  ›│
│ [ Réserver Moto · 22 000 GNF · mar 07:30 ] │
└──────────────────────────────┘
```

## Customer — Driver arriving (Dribbble screen 1)
```
┌──────────────────────────────┐
│ (←)                     (➤)  │
│              ■               │
│        ╱ green / amber route │
│   ( 4 ) ← ETA bubble         │
│     ◉        🚗              │
│ ┌▓▓ (MD) Chauffeur trouvé ! Mamadou a accepté votre course ▓▓┐
├──────────────────────────────┤
│ Arrivée dans 4 min           │
│ Toyota Corolla verte [RC 4521 B]
│   (MD)        (💬²)      (🛡) │
│ Votre chauffeur  Chat  Sécurité
│ ┌ Code de sécurité   4 8 2 1 ┐│
│ ○ Université Gamal           │
│ ■ Rond-point Bambeto 17 500  │
│ [⇪ Partager le trajet] [Annuler]
└──────────────────────────────┘
```

## Customer — Driver profile (screen 2) & Select a fellow rider (screen 3)
```
┌──────────────────────────────┐  ┌──────────────────────────────┐
│ ▓▓▓▓▓▓▓ green header ▓▓▓▓▓ ✕ │  │ ←  Choisir un co-passager    │
│           (  MD  )           │  │ Invitez qui vous voulez ou…  │
│ Mamadou, chauffeur à Conakry │  │ (A✓) (L)  (O)                │
│ ★★★★★ 1 284 courses          │  │ Alpha Lansana Ousmane        │
│ [4,91][2019][FR·Pular]       │  │ (D)  (M)  (T)                │
│ (Ponctuel)(Prudent)(Propre)  │  │ ─────────────────────────────│
│ [ Choisir un co-passager ]   │  │ Course individuelle  +15 000 │
└──────────────────────────────┘  │ [ Inviter ]                  │
                                  └──────────────────────────────┘
```

## Driver — Offer
```
┌──────────────────────────────┐
│        [● En ligne]          │
│     (map, dimmed)            │
├──────────────────────────────┤
│ (Nouvelle demande)     (19)  │ ← countdown ring
│ 🚗 Taxi           26 500 GNF │
│ 0,8 km · 8,1 km  vos gains · OM
│ ○ Université Gamal (Entrée principale)
│ ■ Rond-point Bambeto         │
│ (AB) Aïssatou B. ★ 4.92      │
│ [Refuser] [   Accepter     ] │
└──────────────────────────────┘
```

## Merchant portal — Live orders (desktop)
```
┌────────┬───────────────────────────────────────────────────────────┐
│ Orders │ Chez Fatou — Saveurs de Guinée          Ouvert [●═]        │
│ Menu   ├─────────────┬──────────────┬─────────────┬────────────────┤
│ Stats  │ NOUVELLES 2 │ PRÉPARATION 3│ PRÊTES 1    │ LIVRAISON 3    │
│ Payouts│ CMD-EF5BLQ  │ CMD-GPW50U   │ CMD-3P7C2T  │ CMD-VQD62D     │
│ Store  │ 1× Riz gras │ [Préparer]   │ 🛵 Mariama  │ MTN · En route │
│        │ [Accepter][Refuser]        │             │                │
└────────┴─────────────┴──────────────┴─────────────┴────────────────┘
```

## Admin — Overview (desktop)
```
┌──────────────┬────────────────────────────────────────────────────────┐
│ Opérations   │ [GMV 71 450 000 GNF][Courses 2 847][Actives 47][312 en ligne][3,8 %]
│ ▸ Vue        │ ┌──────── live map ────────┐ ┌ À traiter ───────────┐
│   Carte      │ │ 🚗 free  🚗 on trip       │ │ 1 SOS  1 SLA  6 litiges│
│   Courses    │ │                          │ │ 5 chauffeurs à vérifier│
│   Appels     │ └──────────────────────────┘ └ Par service (barres) ─┘
│   SOS ①      │ [Canaux donut] [Inclusion: SMS + appels 19 %] [Paiements]
│ Confiance    │
│   Chauffeurs⑤│
│   Litiges ③  │
│ Finance      │
└──────────────┴────────────────────────────────────────────────────────┘
```

## Super admin — Roles & permissions
```
Permission            Support  Appels  Finance  Admin  Super
drivers.verify          ☐        ☐       ☐       ☑      ☑
payments.refund         ☐        ☐       ☑       ☑      ☑
pricing.manage          ☐        ☐       ☐       ☐      ☑
roles.manage            ☐        ☐       ☐       ☐      ☑(locked)
                                                        [Enregistrer]
```
