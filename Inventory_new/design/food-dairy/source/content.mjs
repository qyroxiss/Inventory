// Words, menu, icons and SAMPLE figures shared by every screen, plus the page wrapper the canvas needs.
export const ICON = {
  dashboard:'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  masters:'M9 3h6v5H9zM12 8v4M5 12h14M5 12v3M12 12v3M19 12v3M3 15h4v5H3zM10 15h4v5h-4zM17 15h4v5h-4z',
  vouchers:'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3',
  transactions:'M4 8h14l-4-4M20 16H6l4 4', reports:'M4 20V11M10 20V5M16 20v-7M2 20h20',
  gst:'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  tools:'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  cart:'M3 4h2l2.4 11h10.8L20 7H6.2M9 20h.01M17 20h.01', store:'M4 10l1.5-5h13L20 10M5 10v10h14V10M4 10h16M10 20v-5h4v5',
  down:'M12 4v11M7 10l5 5 5-5M5 20h14', up:'M12 20V9M7 14l5-5 5 5M5 4h14', swap:'M4 8h14l-4-4M20 16H6l4 4',
  party:'M15 19c0-3-2.7-5-6-5s-6 2-6 5M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 8v6M16 11h6',
  moneyIn:'M17 7 7 17M7 9v8h8', moneyOut:'M7 17 17 7M9 7h8v8', back:'M19 12H5M11 18l-6-6 6-6', chev:'M6 9l6 6 6-6',
  edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', del:'M6 6l12 12M18 6 6 18', search:'M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0M20 20l-3.9-3.9', arrow:'M5 12h14M13 6l6 6-6 6' };
export const svg = (d, s=18, w=1.8, st='') => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;${st}"><path d="${d}"></path></svg>`;
export const NAV = [
  ['Dashboard','dashboard',[]],
  ['Masters','masters',[['Accounting Masters',['Group Master','Sub Group Master','Ledger Creation','Sales Executive']],['Inventory Masters',['Stock Group','Stock Sub Group','Stock Item','Godown','Unit Master','Sale Type']]]],
  ['Accounting Vouchers','vouchers',[['Accounting Vouchers',['Receipt','Payment','Journal Voucher','Debit Note','Credit Note']]]],
  ['Transactions','transactions',[['Transactions',['Purchase Invoice','Sales Invoice','Purchase Return','Sales Return','Stock Journal','Tyre Claim']]]],
  ['Reports','reports',[['Inventory Reports',['Stock Summary','Stock Register','Sales Register','Purchase Register','Claim Register','Serial No. Status']],['Accounting Reports',['Profit & Loss','Balance Sheet','Trial Balance','Day Book','Ledger Statement','Outstanding']]]],
  ['GST Reports','gst',[['GST Reports',['GSTR-1','GSTR-3B','GST Audit','HSN Summary','Input Tax Credit']]]],
  ['Tools','tools',[['Tools',['Backup Data','User Management','Role Permissions','Company Settings','Import Data','Logs']]]] ];
export const FIGURES = [['Total Stock Value','₹6,84,250','▲ +4.9%',1],["Today's Sales",'₹26,900','▲ +26.3%',1],['Pending Bills','14','▼ 3 overdue',0],['Cash Balance','₹48,620','▲ +₹6K',1]];
export const WEEK = [['Fri',18400,'18K'],['Sat',22600,'23K'],['Sun',0,'0'],['Mon',24800,'25K'],['Tue',19700,'20K'],['Wed',21300,'21K'],['Thu',26900,'27K']];
export const RECENT = [['Sales Invoice','Gupta Kirana Store','+₹7,011','12m ago',1],['Receipt','Verma General Store','+₹6,200','1h ago',1],['Sales Invoice','Shukla Provision Store','+₹4,380','2h ago',1],['Payment','Awadh Foods Agency','−₹12,000','Yesterday',0],['Purchase Invoice','Awadh Foods Agency','−₹28,400','3 days ago',0]];
export const QUICK = [['New Purchase','cart'],['New Sale','store'],['Receipt','down'],['Payment','up'],['Journal Entry','swap'],['New Party','party']];

// The plain-word line under every menu section and item.
export const HELP={Dashboard:'Today at a glance',Masters:'Items, customers, godowns','Accounting Vouchers':'Money in and out',Transactions:'Sales, purchases, returns',Reports:'How business is doing','GST Reports':'For your GST returns',Tools:'Settings, users, backup',
'Group Master':'Groups for your accounts','Sub Group Master':'Smaller groups inside a group','Ledger Creation':'Add a customer or supplier','Sales Executive':'People who sell for you','Stock Group':'Main types of goods','Stock Sub Group':'Smaller types inside a group','Stock Item':'Add goods you buy and sell',Godown:'Places where you keep stock','Unit Master':'Pcs, Kg, Box and so on','Sale Type':'Kinds of sale bills',
Receipt:'Money you received',Payment:'Money you paid','Journal Voucher':'Adjust between two accounts','Debit Note':'Claim an amount from a supplier','Credit Note':'Give an amount back to a customer','Purchase Invoice':'Bill for goods you bought','Sales Invoice':'Bill for goods you sold','Purchase Return':'Goods sent back to a supplier','Sales Return':'Goods a customer gave back','Stock Journal':'Move or adjust stock','Tyre Claim':'Claim for a faulty tyre',
'Stock Summary':'Stock you have and its value','Stock Register':'Every in and out of an item','Sales Register':'List of all sales','Purchase Register':'List of all purchases','Claim Register':'List of all claims','Serial No. Status':'Find a piece by its number','Profit & Loss':'What you earned and spent','Balance Sheet':'What you own and what you owe','Trial Balance':'Check that accounts match','Day Book':'Everything done in a day','Ledger Statement':"One party's full account",Outstanding:'Who still has to pay',
'GSTR-1':'Sales details for GST','GSTR-3B':'Monthly GST summary','GST Audit':'Find mistakes before filing','HSN Summary':'Totals for each HSN code','Input Tax Credit':'GST you can claim back','Backup Data':'Save a copy of your data','User Management':'Add people who can log in','Role Permissions':'Choose what each person sees','Company Settings':'Change how the app works','Import Data':'Bring data from old software',Logs:'See who did what'};

export const page = ({title, fonts, css, body, script}) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?${fonts}&amp;display=swap" rel="stylesheet">
<style>
${css}
</style>
</helmet>
${body}
</x-dc>
${script}
</body>
</html>
`;
