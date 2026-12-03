# Malwa WA Smart v2.0.5

Replaces **Malwa Smart Lead Capture**. Remove the old extension first.

## Install
1. `chrome://extensions` → Remove old Malwa extension
2. Developer mode ON → Load unpacked → this `malwa-wa-smart` folder  
   (or install zip from CRM Settings → WhatsApp Extension → Install)
3. Popup → paste CRM connect code → Save
4. Open https://web.whatsapp.com → open a **CRM community** group (Jobs / Accounts / …)
5. Bottom-right floating **WA** icon = status (green = ON). Tap icon for details.

## HARD LOCK (v2.0.5)
Extension **only** processes messages from these CRM community groups:

- Jobs, Accounts, Customer, Vendors, Supplier, Employee  
- Announcements, Inventory, O&M  

**Personal chats, random groups, and DMs are ignored** — content script + background worker + CRM API all reject them.

## Capture behaviour
- Sidebar: sync only when a CRM-mapped group shows **activity** (preview change / unread)
- Open group: reads only the **last 3** messages (soft poll ~6s)
- HUD shows `LOCKED: sirf CRM community groups` when a non-CRM chat is open

Community group messages auto-sync to CRM Settings → WhatsApp Data.
