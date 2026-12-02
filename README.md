# Nyxa

Réseau social chiffré et pair-à-pair pour l'OPSEC, l'OSINT et le hacking éthique. Il n'y a ni compte, ni serveur de données, ni traceur : tout est chiffré sur ton appareil.

## Fonctions

- **Coffre local chiffré** : toutes les données sont dans IndexedDB, chiffrées en AES-256-GCM avec une clé dérivée de ton mot de passe (PBKDF2, 600 000 itérations). Il n'existe aucune récupération possible.
- **Profil façon Discord** : avatar, bannière, statut, bio, badges, liens. L'identifiant `#xxxx` vient de ta clé de signature, donc personne ne peut l'usurper.
- **Communauté P2P** : espaces et salons (chat et fil), réactions, images, messages privés.
  - Transport en WebRTC (Trystero). La signalisation passe par des relais Nostr publics et elle est chiffrée.
  - Chaque message est chiffré de bout en bout (AES-GCM, clé dérivée du code d'invitation) et signé (ECDSA P-256). Les messages falsifiés sont rejetés.
  - Les messages privés utilisent une clé ECDH propre à chaque paire de personnes.
  - Le « Nyxa Hub » est public. Les espaces privés ne sont accessibles qu'avec leur code d'invitation.
- **Synchro par QR code** : tu scannes le QR code avec ton téléphone et tout se synchronise automatiquement en P2P chiffré dès que les deux appareils sont ouverts.
- **Dossiers OSINT** : entités, attributs sourcés, niveau de confiance, relations, graphe, preuves horodatées avec empreinte SHA-256, timeline, rapport en Markdown ou JSON.
- **Outils** :
  - générateur de mots de passe et de phrases de passe (FR / EN) ;
  - vérification de fuite par HIBP en k-anonymity ;
  - pseudos non reliables, avec une alerte s'ils ressemblent à tes vraies identités ;
  - générateur de profils de couverture (Discord, Roblox, TikTok, Instagram, X, Reddit, GitHub, Twitch, Snapchat) ;
  - analyse et nettoyage des métadonnées (EXIF, GPS, PDF) ;
  - analyse de liens suspects (IP loggers, typosquatting, punycode, raccourcisseurs, traceurs).
- **IA locale** : connexion à Ollama ou LM Studio sur `localhost`. Les modèles « cloud » sont bloqués.
- **Apprendre** : 10 guides avec checklists, un score OPSEC et des niveaux.
- **Mode panique** : efface tout de l'appareil. Le verrouillage automatique et la sauvegarde chiffrée `.nyxa` sont aussi disponibles.

## Limites à connaître

- En WebRTC, les pairs connectés voient ton IP. Utilise un VPN, ou configure ton propre serveur TURN en mode « relais uniquement » dans les réglages.
- Le P2P ne stocke rien sur un serveur : un message n'arrive que si quelqu'un de l'espace est en ligne en même temps. L'historique récent est ensuite échangé entre les membres connectés.
- Toute personne qui a le code d'invitation d'un espace peut le lire. Partage-le avec soin.

## Développement

```bash
npm install
npm run build      # génère dist/ (dépendances, listes de mots, icônes)
npx serve dist
```

Le déploiement sur Vercel se fait avec `npm run build` et la sortie `dist/` (voir `vercel.json`). Les en-têtes de sécurité (CSP stricte, pas de référent, pas d'iframe) sont dans `vercel.json`.

## Licences des dépendances

Trystero (MIT), qrcode-generator (MIT), jsQR (Apache-2.0), an-array-of-french-words (MIT), liste de mots EFF (CC BY 3.0).
