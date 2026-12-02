# github-wrapped

Mon année GitHub 2026 en quelques slides, façon Wrapped. On avance au clic, au tap, ou avec les flèches et la barre d'espace.

Les chiffres viennent de l'API GitHub et sont figés dans `src/data/wrapped.json`. La page ne fait aucun appel à l'API et n'a pas besoin de token.

## Installer

```sh
npm install
```

## Mettre à jour les données (optionnel)

```sh
npm run fetch-data
```

Le script prend `GITHUB_TOKEN`, sinon le token de `gh auth token`. Le token sert seulement au quota. Seuls les repos publics de LeVraiMattokDev sont gardés, tout ce qui est privé est filtré.

Ce qui est compté :

- commits : contributions de commit publiques comptées par GitHub, du 1er janvier à la date du fetch (jours en UTC) ;
- langages : chaque commit compte pour le langage principal de son repo ;
- série : jours consécutifs avec au moins un commit public ;
- étoiles : étoiles reçues cette année sur mes repos publics, sans les miennes ;
- nouveaux repos : repos publics créés cette année, forks compris.

## Lancer en local

```sh
npm run dev
```

## Builder

```sh
npm run build
npm run preview
```

Le site sort dans `dist/`.
