# 读 ReadR

A private graded-reading app for learning Mandarin, for a family of up to ~10 readers.

- Library of graded stories for HSK 1–6 and HSK 7–9 (HSK 3.0 standard; levels 7–9 share one official word list)
- Pinyin modes: **All**, **Graded** (only words at the story's level or above, plus words you're learning), **None**
- Tap a word to see pinyin and English and hear it read aloud. Each tap is saved: those are the words you're learning
- "Read next" picks stories at your level that repeat your learning words
- A word counts as **learned** after you read it in 5 stories without tapping it
- Your reading level is estimated from which words of each HSK level you know
- Admin page: add and delete users, set new passwords, reset progress, import your own texts (stored privately in Supabase)
- Installable on phones (PWA) and works offline for reading

## How it's built

Plain HTML/JS hosted on GitHub Pages, with no build step. User accounts and progress are stored in Supabase (free tier).

```
index.html, styles.css, js/      the app
config.js                         your Supabase URL + anon key
data/dict.json                    HSK 3.0 vocabulary (11,470 words) + character readings
data/stories.json                 built-in stories (made from tools/stories_src.txt)
supabase/schema.sql               database tables and security rules
supabase/functions/admin-users/   admin function (create/delete users, reset passwords)
tools/                            scripts that rebuild dict.json and stories.json
```

## Setup (one time)

### 1. Supabase
1. **SQL Editor** → New query → paste all of `supabase/schema.sql` → **Run**.
2. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up".
3. **Authentication → Users → Add user → Create new user**. Email: `yourname@example.com` (use your chosen username plus `@example.com`). Set a password and tick **Auto Confirm User**. The first user is automatically the admin.
4. **Edge Functions → Deploy a new function → Via editor**. Name it `admin-users`, replace the sample code with `supabase/functions/admin-users/index.ts`, and click **Deploy**.
5. **Project Settings → API**: copy the **Project URL** and the **anon public** key into `config.js`.

### 2. GitHub Pages
1. Upload all files to the `readr` repository (Add file → Upload files, then drag in the folder contents).
2. **Settings → Pages → Build and deployment**: Source "Deploy from a branch", branch `main`, folder `/ (root)` → Save.
3. After about a minute the app is at `https://<your-github-name>.github.io/readr/`.

### 3. Use it
Log in with your username (without `@example.com`). Open **Admin** to add family members. On a phone, open the link and choose "Add to Home Screen".

## Adding stories
- **Private texts** (anything you find online): Admin → Import a text. These stay in your database and are never published on GitHub.
- **Built-in stories**: edit `tools/stories_src.txt`, then run `python3 tools/build_stories.py tools/stories_src.txt data/dict.json data/stories.json`.

## Credits
- Vocabulary: [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT), with readings from pypinyin (MIT).
- Stories: originals written for ReadR.
