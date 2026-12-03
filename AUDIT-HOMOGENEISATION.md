# Audit et homogénéisation SixSigma (3 décembre 2026)

## Périmètre et méthode

Source : archive du dépôt transmise par l'utilisateur. Aucune modification du site GitHub en ligne.

- 53 pages HTML conservées avec leurs noms et leur contenu pédagogique.
- Ajout d'une barre de navigation identique sur toutes les pages et d'un lien de retour à l'accueil.
- Feuille de style dédiée `assets/site-unifie.css`, sans remplacement des styles des outils interactifs ni des procédures JMP.
- Conservation des menus internes des outils (QFD, calculs, filtres JMP).
- Suppression du menu de site historique lorsqu'il était doublonné en tête de page.
- Suppression du doublon des trois boutons d'accès rapide dans l'accueil, maintenant intégrés au menu commun sur toutes les pages.
- Transfert des scripts JSL dans `jsl/`, avec modification des liens de la page `tests-moyennes-jsl.html`.
- Récupération du script `test_tukey_quick.jsl` généré dans cette conversation, absent de l'archive source.
- Correction du lien « Plusieurs proportions » vers `test_plusieurs_proportions_chi2_frequences.jsl` effectivement présent et description du format agrégé `Area` / `Satisfaction` / `Frequency`.

## Limites

- Les scripts JSL n'ont pas été exécutés dans JMP 19 Student. Une vérification fonctionnelle reste nécessaire avant diffusion.
- Le module `loi-normale.html` reste une passerelle vers un site extérieur, non contenu dans l'archive. Sa disponibilité et son intégration en iframe dépendent de ce site.
- Aucun algorithme, équation ou contenu statistique d'une page existante n'a été volontairement corrigé.
- L'homogénéisation porte sur les commandes de navigation, la structure visuelle partagée et l'organisation des fichiers. Les interfaces internes spécialisées conservent leurs styles et comportements propres.

## Déploiement

Décompresser l'archive et copier le **contenu du dossier `sixsigma-isae-supmeca-main/`** à la racine du dépôt GitHub. Conserver les dossiers `assets/`, `data/`, `jmp/` et `jsl/`.

Important : si GitHub conserve les anciens `.jsl` à la racine, ils pourront être supprimés **après** validation des nouveaux liens. Les liens web mis à jour pointent exclusivement vers `jsl/`.
