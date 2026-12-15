# NextExplorer

## Documentation

- [NextExplorer documentation](https://explorer.nxz.ai/) — the full upstream manual.
- [Features](https://explorer.nxz.ai/experience/features.html) — what the file manager can do, screen by screen.
- [User volumes](https://explorer.nxz.ai/admin/user-volumes.html) — assigning folders to the people you add.

## What you get on StartOS

One web interface, and a location called **Files** behind it. Everything you upload there lives on your server and goes into your StartOS backups along with your accounts, your share links and your settings. You can also give NextExplorer your StartOS shared volumes, and they appear beside **Files**.

StartOS issues the admin sign-in for you rather than leaving you to create it in a setup screen, and it is the only place that credential can be changed. Each extra account you create is private by default: its own **My Files** space, and no shared folders until you grant them.

## Getting set up

1. StartOS will show a task telling you to set an admin password — the service will not start until you do.
2. Run the **Set Admin Password** action. It generates a strong password and shows it to you along with the email address to sign in with. **Copy both into your password manager now.**
3. Start NextExplorer and open the **Web UI**.
4. Sign in with the email and password from step 2.

You'll find a location called **Files** in the sidebar under **Locations**. That's your storage — everything you put there is kept on your server. To keep things apart, such as a music library for Jellyfin, add more locations with the **Add Location** action.

## Coming from File Browser

If File Browser or FileBrowser Quantum is installed on this server, StartOS shows a task suggesting you import its files. You can run it right away or dismiss it and come back later.

**Only your files come across.** The **Import Files from File Browser** action copies everything in File Browser's storage into a new location called **FileBrowser**. It does not touch File Browser, it takes seconds however much you have stored, and it uses no extra space. Run it again at any time and it picks up only what is new.

What the import does not bring, because File Browser keeps it in its own database:

- **Accounts and passwords.** Create each person's account again in NextExplorer under **Settings → Admin → Users**.
- **Folder restrictions.** Open each new account's **Volumes** tab and add the FileBrowser location, or just the folders they should reach.
- **Share links.** Existing links keep pointing at File Browser. Share the files again from NextExplorer.
- **Settings and branding.**

Once you have checked the result, move on: point any other service that reads from File Browser (Jellyfin, Immich, Nextcloud, qBittorrent, Start9 Pages and the like) at NextExplorer instead, and only then uninstall File Browser. Moving folders from the FileBrowser location into Files is instant.

**If you use Nextcloud**, look in its NextExplorer folder before you uninstall File Browser. That folder shows the Files location, so if what you imported is not there, move it from the FileBrowser location into Files and it will appear.

## Using NextExplorer

### Web interface

Drag files onto the page to upload them, or use the upload button. Folders work the way you'd expect: create them, drag things between them, rename and delete.

Click a file to preview it. Images, video, audio, PDFs and common document formats open in the browser. Text and code files open in an editor you can save from.

The first time you add a lot of files, thumbnails take a little while to appear — they're generated in the background.

Trash and file versions are enabled by default. Deleted files and earlier versions continue to use storage and are included in your StartOS backups. Adjust retention in NextExplorer's settings. The **Remove Location** action bypasses the trash and permanently deletes the whole location, including its retained trash and versions.

### Shared volumes

A shared volume is storage you create in StartOS, outside any one service: a folder on the server, an attached drive, or a network share. Give one to NextExplorer and it appears under **Locations** beside **Files**, under the volume's name.

1. In StartOS, open **System → Shared Volumes** and create a volume, or pick one you already have.
2. Give NextExplorer access to it, there or on this service's **Shared Volumes** tab. **Read** lets NextExplorer browse and download its files. **Read/write** lets NextExplorer upload, rename, move and delete files there for users with write access. Deleted files can go into NextExplorer's trash, in a hidden `.nextexplorer` folder on the volume.
3. NextExplorer restarts by itself and the volume is listed under **Locations**.

Things to know:

- **Only you see it at first.** The admin account sees every location. Other accounts see a shared volume only after you add it in their **Volumes** tab, the same as **Files**.
- **Copied files on network shares may show a new modification date.** The share can refuse to preserve the original date even when it allows the copy.
- **A StartOS backup of NextExplorer does not include shared volumes.** Back each volume up on its own.
- **Favorites, share links and account assignments follow a rename in StartOS.** If the new name already has access rules or is used as an account's volume label, check the rules after the rename: access can become more restrictive.
- **Removing NextExplorer's access forgets what pointed into the volume:** share links, favorites, access rules, and the accounts you gave it to. Giving access again does not bring them back.
- **If a volume is offline** (an unplugged drive, a network share that is down), NextExplorer keeps running, the volume shows empty, and the **Shared Volumes** health check names it.
- **A volume with a name NextExplorer cannot use is not shown**, and the health check says why. Rename it or, if a location has the same name, rename that location. If the grant is still in place, the volume keeps its links and assignments.
- Giving, removing or changing access restarts the service, which takes a few seconds.

### Sharing

Right-click a file or folder and choose to share it. NextExplorer creates a link you can send to someone. Anyone with the link can open it without an account, so treat those links as secrets.

### Adding people

Go to **Settings → Admin → Users** and create an account. A new account starts with nothing shared: it sees only its own **My Files** space, which no one else can open.

To let someone into your files, open their account, go to the **Volumes** tab, and add each folder they should reach — you give it a label, pick the folder, and choose read-only or read/write. They see the labels you chose and nothing else. You manage all of this inside NextExplorer; StartOS is not involved.

Your own account is the administrator and always sees every folder.

### Actions

**Set Admin Password** — generates a new random password for the admin account. Use it the first time, and any time you want to rotate the credential. Once a password is set, it asks you to confirm first, because the current password stops working.

**Add Location**, **Rename Location**, **Remove Location** — in the **Locations** group. Manage the top-level folders listed under Locations in NextExplorer, which NextExplorer itself cannot create, rename or delete. Rename and Remove each start by choosing a location, and Remove asks you to type its name to confirm. Each restarts NextExplorer if it is running, which takes a few seconds. Renaming or removing one breaks everything that refers to it by name: accounts you gave it to in their **Volumes** tab, share links to files inside it, and other services pointed at it. **Remove Location deletes everything in the location, permanently.**

**Import Files from File Browser** — copies the files stored in File Browser or FileBrowser Quantum into a location called FileBrowser. If a shared volume is already named FileBrowser, rename it or remove NextExplorer's grant before importing. Files only; see [Coming from File Browser](#coming-from-file-browser). Shown only while File Browser is installed.

Change the admin password **here**, not inside NextExplorer. StartOS re-applies the stored password every time the service starts, so a change made in NextExplorer's own settings page will be undone on the next restart. This applies only to the admin account you were given at setup — passwords for accounts you create inside NextExplorer work normally and are never touched.

## Limitations

**The built-in terminal is unavailable.** Upstream ships a terminal that gives any administrator a shell inside the service, and it is switched off here. Nothing else in the file manager depends on it.
