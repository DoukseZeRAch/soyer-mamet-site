# Questionnaires Soyer & Mamet

Site statique destiné à GitHub Pages, avec deux questionnaires (`equipe/` et `sylvie/`) et un dossier d’offre confidentiel (`offre/`).
Les brouillons restent dans le navigateur. L'envoi explicite enregistre une ligne dans un Google Sheet privé et peut envoyer une notification mail contenant le résumé.

## État de la configuration

Le [dépôt GitHub](https://github.com/DoukseZeRAch/soyer-mamet-site) est créé et le [site GitHub Pages](https://douksezerach.github.io/soyer-mamet-site/) est publié.

L'URL Google Apps Script est configurée dans `assets/config.js`. La réception a été vérifiée le 30 novembre 2026 avec un envoi technique pour chacun des deux questionnaires. Les réponses sont enregistrées dans les onglets Équipe et Sylvie du tableau privé configuré côté Google. Les instructions ci-dessous permettent de reproduire ou modifier cette installation.

## 1. Activer la réception Google Sheets et mail

1. Ouvrir [Google Apps Script](https://script.google.com/home/start), créer un projet et le nommer « Réponses Soyer & Mamet ».
2. Remplacer le contenu de `Code.gs` par [google-apps-script/Code.gs](google-apps-script/Code.gs).
3. Dans **Paramètres du projet → Propriétés du script**, ajouter `NOTIFICATION_EMAIL` avec l'adresse destinataire souhaitée. Laisser cette propriété absente ou vide pour recevoir uniquement dans Google Sheets. Ne pas mettre l'adresse ni des identifiants Google dans le code public du site.
4. Enregistrer, sélectionner la fonction `initialiser`, puis **Exécuter**. Autoriser le projet dans son propre compte Google. Le script crée un classeur privé avec les onglets **Équipe** et **Sylvie**, et enregistre son identifiant automatiquement. Son lien apparaît dans le journal d'exécution. Réexécuter cette fonction réutilise le classeur sans effacer les réponses.
5. **Déployer → Nouveau déploiement → Application Web** : exécuter en tant que **Moi**, accès **Tout le monde**. Le point de réception doit accepter les visiteurs sans connexion Google ; le classeur, lui, reste privé. Si le compte professionnel interdit ce réglage, un administrateur doit permettre ce type de déploiement.
6. Copier l'URL terminée par `/exec` dans la propriété `endpoint` de [assets/config.js](assets/config.js), puis publier cette modification sur GitHub. Ne pas utiliser l'URL `/dev`.

Le tableau conserve une colonne par question, le résumé et le statut du mail. Si Google refuse l'envoi du mail (quota ou autre erreur), les réponses restent dans le tableau et le statut indique l'échec. Une nouvelle tentative du même envoi ne crée pas de doublon et ne renvoie pas le mail. Consulter le tableau pour les notifications en échec.

Le service accepte les réponses anonymes à une URL publique : il valide la structure et la taille des données, mais ne constitue pas un contrôle d'identité ni une protection complète contre le spam. Ne pas partager le classeur publiquement. Ne pas saisir de données de dossiers clients dans les exemples du questionnaire.

## 2. Publier directement sur GitHub Pages

1. Créer un dépôt **public** vide nommé `soyer-mamet-site` sur le compte GitHub souhaité. Les fichiers du site et les questions seront publics, les réponses resteront dans Google Sheets. GitHub Pages est disponible gratuitement pour les dépôts publics.
2. Envoyer les fichiers sur la branche `main` :

   ```powershell
   git remote add origin https://github.com/VOTRE_COMPTE/soyer-mamet-site.git
   git push -u origin main
   ```

   Une authentification GitHub locale est nécessaire. Si `origin` existe déjà, vérifier `git remote -v` au lieu de l'ajouter à nouveau.

3. Dans le dépôt, ouvrir **Settings → Pages → Build and deployment → Source** et choisir **GitHub Actions**.
4. Dans **Actions**, ouvrir « Publier les questionnaires sur GitHub Pages », puis **Run workflow** si nécessaire. Les prochains envois sur `main` republient le site automatiquement.
5. Récupérer l'adresse confirmée dans **Settings → Pages**. Pour le compte `DoukseZeRAch` et ce nom de dépôt, les adresses attendues sont :
   - Accueil : `https://douksezerach.github.io/soyer-mamet-site/`
   - Équipe : `https://douksezerach.github.io/soyer-mamet-site/equipe/`
   - Sylvie : `https://douksezerach.github.io/soyer-mamet-site/sylvie/`
   - Offre : `https://douksezerach.github.io/soyer-mamet-site/offre/`

Ces adresses ne deviennent actives qu'après un déploiement réussi. Le workflow ne publie que les fichiers du site, pas les tests ni le code Google Apps Script.

## 3. Vérifier l'installation

- Ouvrir chaque questionnaire depuis GitHub Pages, remplir une réponse clairement nommée « TEST », vérifier le résumé puis envoyer.
- Vérifier la présence d'une ligne dans le bon onglet et, si activé, la réception du mail.
- Si la confirmation Google est perdue ou trop lente, le site effectue jusqu'à trois tentatives avec le même identifiant et les mêmes réponses. Le serveur retourne la réception existante sans ajouter de ligne ni renvoyer de mail. Après ces tentatives, le bouton « Vérifier la réception » permet de réessayer ; le message indique que les réponses peuvent déjà être enregistrées.
- Le navigateur doit afficher « Réponses reçues » seulement après confirmation JSON du serveur. Ne pas remplacer l'envoi par `mode: "no-cors"`, qui masque cette confirmation.

Les tests automatisés utilisent des simulations de Google Sheets et MailApp. Ils ne remplacent pas cet essai réel après déploiement.

## Développement local

Node.js 22 ou ultérieur, sans dépendances npm :

```powershell
npm.cmd test
npm.cmd run build
python -m http.server 8000 --directory outputs/site
```

Ouvrir `http://localhost:8000/`. Les chemins relatifs fonctionnent aussi sous le préfixe du dépôt GitHub Pages.

Documentation : [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site), [applications Web Apps Script](https://developers.google.com/apps-script/guides/web), [réponses JSON et redirections](https://developers.google.com/apps-script/guides/content), [MailApp](https://developers.google.com/apps-script/reference/mail/mail-app).
