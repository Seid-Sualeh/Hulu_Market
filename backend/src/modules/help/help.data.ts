import type { HelpCategory, HelpGuide } from "./help.types.js";

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "cat-getting-started",
    title: "Getting Started",
    slug: "getting-started",
    description: "Create your Hulu Market account, navigate the marketplace, and learn how safe trading works.",
    icon: "Compass",
    status: "published",
    order: 1,
  },
  {
    id: "cat-buying",
    title: "Buying on Hulu Market",
    slug: "buying-on-hulu-market",
    description: "Browse verified listings, place escrow orders, and complete purchases with buyer protection.",
    icon: "ShoppingBag",
    status: "published",
    order: 2,
  },
  {
    id: "cat-selling",
    title: "Selling on Hulu Market",
    slug: "selling-on-hulu-market",
    description: "Submit social media channels or digital products, pass admin review, and manage your listings.",
    icon: "Store",
    status: "published",
    order: 3,
  },
  {
    id: "cat-transfers",
    title: "Social Media Account Transfers",
    slug: "social-media-account-transfers",
    description: "Platform-specific ownership transfer guidelines and verification steps for social channels.",
    icon: "ArrowLeftRight",
    status: "published",
    order: 4,
  },
  {
    id: "cat-payments",
    title: "Payments and Deposits",
    slug: "payments-and-deposits",
    description: "Add funds to your wallet, submit deposit receipts, and request withdrawals securely.",
    icon: "Wallet",
    status: "published",
    order: 5,
  },
  {
    id: "cat-escrow",
    title: "Escrow and Order Protection",
    slug: "escrow-and-order-protection",
    description: "Understand how funds are locked in escrow, three-way chat moderation, and release rules.",
    icon: "ShieldCheck",
    status: "published",
    order: 6,
  },
  {
    id: "cat-digital",
    title: "Digital Products and Downloads",
    slug: "digital-products-and-downloads",
    description: "Purchase ebooks, study notes, and templates, receive seller deliveries, and download safely.",
    icon: "BookOpen",
    status: "published",
    order: 7,
  },
  {
    id: "cat-security",
    title: "Account and Security",
    slug: "account-and-security",
    description: "Protect your Hulu Market account, recognize scams, and keep sensitive credentials private.",
    icon: "Lock",
    status: "published",
    order: 8,
  },
  {
    id: "cat-disputes",
    title: "Disputes and Customer Support",
    slug: "disputes-and-customer-support",
    description: "Open an order dispute, submit evidence, and contact Hulu Market administrators for help.",
    icon: "Scale",
    status: "published",
    order: 9,
  },
];

export const HELP_GUIDES: HelpGuide[] = [
  {
    id: "guide-getting-started",
    title: "How Hulu Market Works: Quick Start Guide",
    slug: "how-hulu-market-works",
    shortDescription: "Learn how to register, fund your wallet, and safely buy or sell digital assets using escrow.",
    categorySlug: "getting-started",
    categoryName: "Getting Started",
    overview:
      "Hulu Market is an escrow-protected marketplace for social media channels and digital products. Every purchase locks funds safely until the buyer and seller confirm delivery and an administrator closes the trade.",
    beforeYouStart: [
      "Create an account on Hulu Market with a valid email address and phone number.",
      "Keep your password private and never share account credentials in public or private chats.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Explore the Marketplace",
        description:
          "Browse approved Social Media channels or Digital Products using category, platform, format, and price filters.",
      },
      {
        stepNumber: 2,
        title: "Fund Your Wallet",
        description:
          "Before placing an order, deposit ETB into your Hulu Market wallet via the Deposit page and wait for admin verification.",
      },
      {
        stepNumber: 3,
        title: "Trade Inside Three-Way Escrow Chat",
        description:
          "When you click Buy, funds are locked in escrow and a private three-way chat opens between the buyer, seller, and Hulu Market admin.",
      },
      {
        stepNumber: 4,
        title: "Confirm & Finalize",
        description:
          "After verifying delivery, the buyer marks the transaction complete, the seller confirms transfer, and an administrator closes the trade to release payment.",
      },
    ],
    images: [],
    warnings: [
      "Never pay sellers outside Hulu Market or bypass the escrow system.",
      "Hulu Market administrators will never ask for your password or OTP codes.",
    ],
    troubleshooting: [
      {
        problem: "I cannot click Buy on a listing",
        solution: "Ensure you are signed in, you are not the seller of that listing, and your available wallet balance covers the price.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["start", "overview", "register", "signup", "how it works", "escrow", "beginner"],
    popular: true,
  },
  {
    id: "guide-buying-escrow",
    title: "How to Buy Safely Using Escrow Protection",
    slug: "how-to-buy-safely-with-escrow",
    shortDescription: "Step-by-step instructions for purchasing a listing, verifying delivery, and confirming completion.",
    categorySlug: "buying-on-hulu-market",
    categoryName: "Buying on Hulu Market",
    overview:
      "Every purchase on Hulu Market is protected by escrow. Your payment is locked in your account's locked balance—not sent directly to the seller—until transfer or delivery is verified.",
    beforeYouStart: [
      "Ensure your available wallet balance is at least equal to the listing price.",
      "Review the listing metrics, description, and category carefully before clicking Buy.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Initiate the Escrow Order",
        description:
          "Open the listing you want to purchase and click the Buy button. Confirm the escrow lock when prompted.",
      },
      {
        stepNumber: 2,
        title: "Coordinate in the Inbox Escrow Chat",
        description:
          "You will be redirected to Inbox → Escrow & Orders. Communicate only inside this order chat so admins have a complete audit trail.",
      },
      {
        stepNumber: 3,
        title: "Verify Ownership or Files",
        description:
          "For social media channels, verify you have full ownership before confirming. For digital products, download and inspect the delivered files first.",
      },
      {
        stepNumber: 4,
        title: "Mark Transaction Complete",
        description:
          "Once satisfied, click Mark as Complete and confirm in the modal. Do not confirm early if delivery is incomplete.",
      },
    ],
    images: [],
    warnings: [
      "Never click Mark as Complete before verifying you have received full channel ownership or working digital files.",
      "If the seller pressures you to confirm early or move to an external chat, stop and open a dispute.",
    ],
    troubleshooting: [
      {
        problem: "Insufficient balance error during purchase",
        solution: "Check your available balance (not locked balance) on your Dashboard or Wallet and submit a deposit if needed.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["buy", "purchase", "order", "escrow", "buyer", "mark complete", "confirm"],
    popular: true,
  },
  {
    id: "guide-selling-listing",
    title: "How to List and Sell on Hulu Market",
    slug: "how-to-list-and-sell",
    shortDescription: "Submit your social media channel or digital product for admin review and track approval status.",
    categorySlug: "selling-on-hulu-market",
    categoryName: "Selling on Hulu Market",
    overview:
      "Sellers can list social media channels or reusable digital products through the Sell page. All new listings start in pending status and are reviewed by an administrator before appearing in the public marketplace.",
    beforeYouStart: [
      "Prepare accurate metrics, descriptions, and a clear public cover image.",
      "For digital products, prepare your original PDF, DOCX, PPTX, ZIP, EPUB, or spreadsheet asset.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Create Your Listing",
        description:
          "Go to Sell, choose Social Media Channel or Digital Product, fill out all required details, and accept the seller permission declaration.",
      },
      {
        stepNumber: 2,
        title: "Attach Digital Asset (Digital Products Only)",
        description:
          "Visit My Marketplace and attach your original digital product file so it is stored securely.",
      },
      {
        stepNumber: 3,
        title: "Wait for Admin Review",
        description:
          "Track your listing under My Marketplace (Pending Review). If rejected, read the rejection reason, update your details, and resubmit.",
      },
      {
        stepNumber: 4,
        title: "Deliver & Confirm Transfer",
        description:
          "When a buyer orders, deliver inside the order's Escrow Chat, wait for the buyer to confirm, and then click Confirm Transfer.",
      },
    ],
    images: [],
    warnings: [
      "Submitting misleading metrics, stolen content, or prohibited files will result in listing rejection.",
    ],
    troubleshooting: [
      {
        problem: "My listing was rejected",
        solution: "Open My Marketplace → Rejected, review the admin's rejection reason, fix the issue, and click Edit & Resubmit.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["sell", "listing", "submit", "approve", "rejected", "resubmit", "seller"],
    popular: true,
  },
  {
    id: "guide-telegram-transfer",
    title: "Telegram Channel and Group Ownership Transfer",
    slug: "telegram-channel-and-group-ownership-transfer",
    shortDescription:
      "How to transfer full Telegram channel or group ownership using Two-Step Verification, and how buyers verify the Owner role.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "Telegram",
    overview:
      "Transferring Telegram ownership permanently hands primary creator rights of a Channel or Group to the buyer. Simply adding someone as an administrator does NOT transfer ownership—an administrator can still be removed by the original owner until the official Transfer Ownership flow is completed inside Telegram. Hulu Market does not perform or automate external Telegram transfers; buyers and sellers execute the transfer directly in the official Telegram app while coordinated inside their Hulu Market escrow order chat.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is in processing status and funds are locked before starting any transfer.",
      "Two-Step Verification (2FA / Cloud Password) must be enabled on the seller's Telegram account for at least 7 days prior to transfer.",
      "The seller's current Telegram device session must be active for at least 24 hours (reinstalling the app or signing into a new device resets this 24-hour timer).",
      "Only the original Creator/Owner of the channel or group can transfer ownership—regular administrators cannot.",
      "The buyer must be a member of the channel or group and have a valid Telegram username.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Verify Two-Step Verification & Session Age",
        description:
          "On the seller's Telegram account, open Settings → Privacy and Security → Two-Step Verification and confirm a cloud password has been active for at least 7 days, and the current session is at least 24 hours old.",
      },
      {
        stepNumber: 2,
        title: "Promote the Buyer to Administrator with All Rights",
        description:
          "Open the Channel Info (or Group Info) → Administrators → Add Administrator, select the buyer's verified Telegram username, and enable ALL administrator permissions (including Add New Admins). Save changes. Note: At this stage, the buyer is only an admin, not the owner.",
      },
      {
        stepNumber: 3,
        title: "Complete Channel Ownership Transfer",
        description:
          "Re-open the buyer's entry inside Administrators, scroll to the bottom, tap 'Transfer Channel Ownership', review Telegram's warning prompt, and enter your own Telegram Two-Step Verification cloud password inside the Telegram app.",
        tip: "Never send your Telegram 2FA cloud password or login code to the buyer or in Hulu Market chat.",
      },
    ],
    secondaryStepsTitle: "Group Ownership Transfer (Where the Procedure Differs)",
    secondarySteps: [
      {
        stepNumber: 1,
        title: "Open Group Info & Administrators",
        description:
          "Open the Telegram Group → tap the group name → Edit (or Settings) → Administrators. Ensure the buyer is already a group member before promoting them.",
      },
      {
        stepNumber: 2,
        title: "Grant Full Group Admin Permissions",
        description:
          "Promote the buyer and toggle on all group admin rights (including Add New Admins and Remain Anonymous if applicable), then save.",
      },
      {
        stepNumber: 3,
        title: "Tap 'Transfer Group Ownership'",
        description:
          "Open the buyer's admin permissions screen again, scroll to the bottom, tap 'Transfer Group Ownership', and confirm with your Telegram Two-Step Verification password.",
      },
    ],
    images: [],
    warnings: [
      "Adding a buyer as an Administrator is NOT an ownership transfer. Until 'Transfer Channel Ownership' or 'Transfer Group Ownership' completes, the seller remains the Owner.",
      "NEVER share Telegram login codes, SMS/in-app OTPs, or Two-Step Verification passwords inside Hulu Market chat or anywhere else.",
      "Hulu Market cannot perform Telegram transfers on behalf of customers. Any issue must be handled through your Hulu Market escrow order and Support workflow.",
      "Buyers must NEVER mark an escrow order complete simply because the seller claims the transfer is done.",
    ],
    buyerVerification: [
      "Open the Telegram Channel or Group Info → Administrators list and verify your own account now displays the 'Owner' badge.",
      "Confirm the seller's account no longer holds the 'Owner' role and remove any unwanted legacy administrators or bots.",
      "Verify the channel/group handle, subscriber/member count, and posting rights match the Hulu Market listing before confirming completion.",
    ],
    sellerResponsibilities: [
      "Ensure 2FA (7+ days) and device session (24+ hours) requirements are met before listing or accepting an order.",
      "Only transfer ownership after verifying an active Hulu Market escrow order is locked.",
      "Do not retain hidden bots or secondary admin accounts after transfer unless explicitly agreed.",
    ],
    troubleshooting: [
      {
        problem: "The 'Transfer Channel Ownership' or 'Transfer Group Ownership' button is missing",
        solution:
          "Check that Two-Step Verification has been active for at least 7 days, your current device session is at least 24 hours old, you are the original Creator/Owner, and all administrator permissions are enabled for the buyer.",
      },
      {
        problem: "Buyer only sees Admin rights instead of Owner",
        solution:
          "The seller only added the buyer as an administrator and has not yet completed the 'Transfer Ownership' confirmation step with their 2FA password.",
      },
    ],
    faqs: [
      {
        question: "Can Hulu Market transfer the Telegram channel for me?",
        answer:
          "No. Telegram ownership transfers can only be executed by the current Owner inside the official Telegram app. Hulu Market protects the payment in escrow while you complete the transfer.",
      },
      {
        question: "Should I share my Telegram password or login code so the buyer can check the channel?",
        answer:
          "Never. Sharing login codes or 2FA passwords compromises your entire personal Telegram account. Use Telegram's built-in Administrator and Transfer Ownership flow instead.",
      },
    ],
    officialLinks: [
      { label: "Telegram Official FAQ", url: "https://telegram.org/faq" },
      { label: "Telegram Core Documentation", url: "https://core.telegram.org/" },
    ],
    lastUpdated: "2026-12-16",
    lastVerified: "2026-12-16",
    needsAdminReview: [
      "Confirm direct Telegram Help FAQ anchor URLs and exact mobile menu labels before publishing.",
    ],
    status: "draft",
    keywords: [
      "telegram",
      "channel",
      "group",
      "ownership",
      "transfer",
      "admin",
      "2fa",
      "two-step verification",
    ],
    popular: false,
  },
  {
    id: "guide-youtube-transfer",
    title: "YouTube Channel Ownership Transfer",
    slug: "youtube-channel-ownership-transfer",
    shortDescription:
      "How Google Brand Account ownership transfers work for YouTube channels, the 7-day primary owner rule, and channel permission limits.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "YouTube",
    overview:
      "Not every YouTube channel supports the same transfer procedure. Formal ownership transfer without sharing Google Account passwords is only supported when the YouTube channel is linked to a Google Brand Account. Channels managed solely under a personal Google Account or via YouTube Studio's newer 'Channel Permissions' feature cannot transfer Primary Owner directly until linked to a Brand Account (or opted out of Channel Permissions back to Brand Account roles). Hulu Market does not execute Google/YouTube transfers; buyers and sellers must follow Google's official Brand Account transfer process.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before inviting or transferring permissions.",
      "Verify whether the YouTube channel is connected to a Brand Account (check YouTube Studio → Settings → Permissions).",
      "If the channel uses YouTube Studio 'Channel Permissions', the seller must opt out / switch back to Brand Account permissions before Brand Account owner roles become available.",
      "Understand Google's mandatory 7-day waiting period: a newly invited Owner must remain an Owner for at least 7 days before they can be promoted to Primary Owner.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Open Brand Account Permissions",
        description:
          "Signed in as the current Primary Owner, open Google Account → Brand Accounts (or YouTube Settings → Add or remove managers) and select the Brand Account linked to the YouTube channel.",
      },
      {
        stepNumber: 2,
        title: "Invite the Buyer as an Owner",
        description:
          "Click Manage permissions → Invite new users, enter the buyer's Google email address, select the 'Owner' role (NOT 'Manager'), and send the invite.",
      },
      {
        stepNumber: 3,
        title: "Buyer Accepts & Waits 7 Days",
        description:
          "The buyer accepts the email invitation. Google's mandatory 7-day security waiting period starts once the buyer becomes an Owner.",
      },
      {
        stepNumber: 4,
        title: "Promote Buyer to Primary Owner",
        description:
          "After the full 7 days have passed, return to Brand Account → Manage permissions, change the buyer's role from 'Owner' to 'Primary Owner', and confirm. Only then can previous owners/managers be removed.",
      },
    ],
    images: [],
    warnings: [
      "YouTube Studio 'Channel Permissions' (Manager/Editor roles) are NOT Brand Account ownership. Granting Studio permissions alone does not transfer channel ownership.",
      "NEVER share your Google Account password, backup codes, or 2-Step Verification prompts in Hulu Market chat.",
      "Do not mark the Hulu Market escrow order complete until the 7-day period has elapsed and the buyer is confirmed as 'Primary Owner' with the seller removed.",
      "Hulu Market cannot bypass Google's 7-day waiting period or perform transfers on behalf of customers.",
    ],
    buyerVerification: [
      "Open Google Brand Accounts → Manage permissions and confirm your Google account is listed as 'Primary Owner' (not merely 'Owner' or 'Manager').",
      "Verify the seller's Google account and any unknown managers have been removed from the Brand Account.",
      "Open YouTube Studio and confirm channel settings, monetization/analytics access, and content match the listing.",
    ],
    sellerResponsibilities: [
      "Confirm Brand Account eligibility before listing or clearly disclose channel permission setup.",
      "Invite the buyer using the 'Owner' role and complete the 'Primary Owner' promotion after 7 days.",
    ],
    troubleshooting: [
      {
        problem: "Cannot change role to Primary Owner (error or disabled dropdown)",
        solution:
          "Google enforces a strict 7-day waiting period from the moment the new Owner accepted the invitation. Wait until 7 full days have passed.",
      },
      {
        problem: "Manage permissions in Brand Account is missing or redirected to YouTube Studio",
        solution:
          "The channel is likely using YouTube Studio Channel Permissions instead of Brand Account roles. The Primary Owner must opt out of Studio Permissions first if eligible.",
      },
    ],
    faqs: [
      {
        question: "Do all YouTube channels support Brand Account Primary Owner transfer?",
        answer:
          "No. Personal channels not linked to a Brand Account, supervised accounts, or channels locked to Studio-only permissions do not follow the exact same flow without first moving or opting out.",
      },
      {
        question: "Why must we wait 7 days before completing the transfer?",
        answer:
          "Google enforces a 7-day security cooldown on Brand Account Primary Owner changes to protect channels from hijacking.",
      },
    ],
    officialLinks: [
      {
        label: "YouTube Help: Change Channel Owners and Managers with a Brand Account",
        url: "https://support.google.com/youtube/answer/4628007",
      },
      {
        label: "YouTube Help: Move Your YouTube Channel to a Brand Account",
        url: "https://support.google.com/youtube/answer/3056283",
      },
    ],
    lastUpdated: "2026-12-16",
    lastVerified: "2026-12-16",
    needsAdminReview: [
      "Verify current YouTube Studio opt-out behavior for channels enrolled in Channel Permissions before publishing.",
    ],
    status: "draft",
    keywords: [
      "youtube",
      "brand account",
      "primary owner",
      "channel",
      "transfer",
      "7 days",
      "google",
    ],
    popular: false,
  },
  {
    id: "guide-facebook-transfer",
    title: "Facebook Page Access and Ownership",
    slug: "facebook-page-access-and-ownership",
    shortDescription:
      "Understand Full Control vs. Task Access, Meta Business Portfolio ownership, and how buyers verify control of a Facebook Page.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "Facebook",
    overview:
      "Facebook Page administration distinguishes between Task Access (partial permissions to post, reply, or view insights) and Full Control (ability to manage settings and add/remove admins). Granting Task Access or even Page-level access while a Page remains owned inside a seller's Meta Business Portfolio is NOT a full ownership transfer. Depending on whether the Page is managed directly via the New Page Experience or owned inside a Meta Business Portfolio, the seller must grant Full Control at the appropriate level and remove previous ownership.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before granting or accepting access.",
      "Determine whether the Page is owned inside a Meta Business Portfolio (business.facebook.com) or managed directly by a personal Facebook profile.",
      "Both buyer and seller should have verified personal Facebook profiles with Two-Factor Authentication enabled.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Check Whether a Meta Business Portfolio Owns the Page",
        description:
          "Open Meta Business Suite → Settings → Accounts → Pages to see if the Page is claimed inside a Business Portfolio. If it is, Page-level access alone is insufficient because the Business Portfolio retains ultimate ownership.",
      },
      {
        stepNumber: 2,
        title: "Grant Full Control in Meta Business Portfolio (If Applicable)",
        description:
          "In Meta Business Suite → Settings → People, click Add People, enter the buyer's email, assign Full Control (Admin) to the Business Portfolio and Full Control over the Facebook Page asset, then have the buyer accept the invite.",
      },
      {
        stepNumber: 3,
        title: "Or Grant Full Control via New Page Experience Page Access",
        description:
          "If not owned by a Business Portfolio, switch to the Page → Settings & privacy → Settings → Page access → People with Facebook access → Add New, search for the buyer, and toggle 'Allow this person to have full control' ON.",
      },
      {
        stepNumber: 4,
        title: "Confirm Buyer Acceptance & Remove Seller Access",
        description:
          "After the buyer accepts Full Control and verifies they can manage Page access and Business Portfolio ownership, the seller removes their own access.",
      },
    ],
    images: [],
    warnings: [
      "Task Access is NOT ownership—Task Access users cannot manage roles or remove the original owner.",
      "If a Page remains inside the seller's Meta Business Portfolio, granting only Facebook Page access does NOT transfer full ownership.",
      "NEVER share your personal Facebook login password or Two-Factor Authentication codes in Hulu Market chat.",
      "Hulu Market cannot perform Meta/Facebook transfers on your behalf. Do not mark an order complete until you independently verify Full Control and removal of the seller.",
    ],
    buyerVerification: [
      "Check Page Access → People with Facebook access and confirm your profile has 'Full Control' and the seller is no longer listed.",
      "If applicable, open Meta Business Suite → Settings → Pages and confirm the Page is no longer controlled by the seller's Business Portfolio.",
    ],
    sellerResponsibilities: [
      "Disclose whether the Page is linked to a Meta Business Portfolio before accepting an order.",
      "Grant Full Control (never Task Access) and remove your own access once the buyer confirms receipt.",
    ],
    troubleshooting: [
      {
        problem: "Buyer cannot remove the seller or change Business Portfolio settings",
        solution:
          "The buyer was granted Task Access instead of Full Control, or the Page is still owned by the seller's Meta Business Portfolio.",
      },
      {
        problem: "Meta delays role removal for newly added admins",
        solution:
          "Meta may apply temporary security cooldowns on newly added admins. Keep the escrow order open and coordinate in Hulu Market escrow chat until removal succeeds.",
      },
    ],
    faqs: [
      {
        question: "What is the difference between Full Control and Task Access?",
        answer:
          "Task Access only allows specific actions like creating posts or viewing insights. Full Control allows managing settings, permissions, and deleting or transferring Page control.",
      },
    ],
    officialLinks: [
      {
        label: "Meta Business Help: About Page Access & Full Control",
        url: "https://www.facebook.com/help/289207354498410",
      },
      {
        label: "Meta Business Help: Add People to a Business Portfolio",
        url: "https://www.facebook.com/business/help/2169003770027706",
      },
    ],
    lastUpdated: "2026-12-16",
    lastVerified: "2026-12-16",
    needsAdminReview: [
      "Verify current Meta Business Portfolio asset-transfer vs. Full Control removal UI steps before publishing.",
    ],
    status: "draft",
    keywords: [
      "facebook",
      "meta",
      "page access",
      "full control",
      "task access",
      "business portfolio",
      "ownership",
    ],
    popular: false,
  },
  {
    id: "guide-instagram-handover",
    title: "Instagram Account Handover",
    slug: "instagram-account-handover",
    shortDescription:
      "Security checklist for Instagram account handover: Accounts Center contact details, recovery info, and two-factor authentication updates.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "Instagram",
    overview:
      "Unlike Telegram channels or Google Brand Accounts, Instagram does not provide a universal built-in 'Transfer Ownership' button. Account handover relies on updating the account's registered contact and recovery details (email and phone number), password, Meta Accounts Center links, and Two-Factor Authentication (2FA) under active Hulu Market escrow supervision. Because Meta security checks and cooldowns vary by account history, review every step carefully and never share personal passwords or login codes in public or escrow chat.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before starting any handover.",
      "Unlink any unrelated personal Facebook or Meta Accounts Center profiles that should not remain connected to the Instagram account.",
      "Prepare a clean, buyer-controlled email address and phone number dedicated to the account.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review Accounts Center & Linked Contacts",
        description:
          "In the Instagram app, open Settings and privacy → Accounts Center → Personal details and review the registered email address, phone number, and any linked accounts.",
      },
      {
        stepNumber: 2,
        title: "Update Contact & Recovery Information",
        description:
          "Replace the seller's recovery email and phone number with the buyer's verified contact details and confirm the verification codes sent by Instagram.",
      },
      {
        stepNumber: 3,
        title: "Reset Password & Update Two-Factor Authentication",
        description:
          "Under Accounts Center → Password and security, update the password directly to a buyer-controlled password and re-enroll Two-Factor Authentication (Authenticator app recommended) on the buyer's device, removing old seller devices from 'Where you're logged in'.",
      },
    ],
    images: [],
    warnings: [
      "Instagram does NOT have a universal formal ownership-transfer tool; original account creation history and Meta security checks may still apply.",
      "NEVER send passwords, SMS codes, WhatsApp codes, or 2FA backup codes inside Hulu Market chat.",
      "Hulu Market cannot perform Instagram handovers on behalf of customers. Do not mark an order complete until you independently verify email, phone, password, 2FA, and active sessions.",
    ],
    buyerVerification: [
      "Check Settings and privacy → Accounts Center → Personal details and confirm ONLY your email and phone number are attached.",
      "Check Password and security → Where you're logged in and remove all unrecognized or seller devices.",
      "Confirm Two-Factor Authentication is configured with your own authenticator app and backup codes.",
    ],
    sellerResponsibilities: [
      "Remove unrelated personal Meta/Facebook account links prior to handover.",
      "Cooperate with verification prompts until the buyer confirms full recovery control.",
    ],
    troubleshooting: [
      {
        problem: "Instagram blocks changing email/phone or password from a new device",
        solution:
          "Meta often enforces temporary security cooldowns when logging in from a new location or device. Keep the escrow order open and resolve via Meta's official security prompts or open a Hulu Market Support ticket if needed.",
      },
    ],
    faqs: [
      {
        question: "Does Instagram have an official 'Transfer Ownership' button like Telegram?",
        answer:
          "No. Instagram does not offer a universal formal ownership-transfer button. Handover requires updating recovery email, phone, password, linked Accounts Center profiles, and 2FA.",
      },
    ],
    officialLinks: [
      {
        label: "Instagram Help Center: Account Security",
        url: "https://help.instagram.com/369001149843369",
      },
      {
        label: "Instagram Help Center: Two-Factor Authentication",
        url: "https://help.instagram.com/1582474155197965",
      },
    ],
    lastUpdated: "2026-12-16",
    lastVerified: "2026-12-16",
    needsAdminReview: [
      "Verify current Meta Accounts Center handover restrictions and original-email recovery policies before publishing.",
    ],
    status: "draft",
    keywords: [
      "instagram",
      "handover",
      "accounts center",
      "two-factor authentication",
      "2fa",
      "recovery email",
      "security",
    ],
    popular: false,
  },
  {
    id: "guide-tiktok-handover",
    title: "TikTok Account Handover & Business Center Transfer",
    slug: "tiktok-account-handover-and-transfer",
    shortDescription:
      "How TikTok creator account handovers work (phone, email, password, 2-step verification) vs. TikTok Business Center asset transfers.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "TikTok",
    overview:
      "Standard TikTok personal and creator accounts do not have a universal formal 'Transfer Ownership' button, so handover relies on updating the linked phone number, email address, password, and 2-step verification settings. By contrast, TikTok Business Center and Advertiser accounts support formal Business Center admin transfers for approved assets. Hulu Market does not perform TikTok transfers on behalf of customers; buyers and sellers must complete the process directly in TikTok while protected by Hulu Market escrow.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before beginning any handover.",
      "Prepare a buyer-controlled email address and phone number that are not already bound to another conflicting TikTok login.",
      "For Business Center assets, verify whether the listing is a creator profile or a TikTok Business Center / Ad Account.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Review Account Information & Linked Logins",
        description:
          "Open TikTok → Profile → Menu (☰) → Settings and privacy → Account → Account information, and check all linked phone numbers, emails, and third-party login providers (Apple, Google, Facebook).",
      },
      {
        stepNumber: 2,
        title: "Update Phone Number, Email & Unlink Seller Logins",
        description:
          "Replace the seller's email address and phone number with the buyer's verified contact details, and unlink any personal third-party social logins.",
      },
      {
        stepNumber: 3,
        title: "Reset Password & Reconfigure 2-Step Verification",
        description:
          "Under Security & permissions → 2-step verification, configure at least two buyer-controlled verification methods (Authenticator app, SMS, or Email), update the password, and remove old seller devices under Manage devices.",
      },
    ],
    secondaryStepsTitle: "TikTok Business Center Asset Transfer (Business Accounts Only)",
    secondarySteps: [
      {
        stepNumber: 1,
        title: "Confirm Business Center Admin Access",
        description:
          "In TikTok Business Center, open User settings / Organization and confirm the seller holds Business Center Admin permissions and the asset is eligible for transfer.",
      },
      {
        stepNumber: 2,
        title: "Initiate & Approve Asset Transfer",
        description:
          "Assign the buyer as Business Center Admin or execute the Business Center asset transfer flow after resolving any open billing or currency checks.",
      },
    ],
    images: [],
    warnings: [
      "Standard TikTok creator accounts do NOT have a built-in formal ownership transfer button; always remove third-party logins and old devices.",
      "NEVER share TikTok passwords, SMS verification codes, or authenticator backup codes inside Hulu Market chat.",
      "Hulu Market cannot perform TikTok transfers on your behalf. Do not mark an order complete until you independently verify phone, email, 2-step verification, and device sessions.",
    ],
    buyerVerification: [
      "Open Settings and privacy → Account → Account information and confirm only your email and phone number are linked.",
      "Open Security & permissions → Manage devices and confirm only your own device is logged in.",
      "Verify 2-step verification is active with your own phone/email/authenticator app.",
    ],
    sellerResponsibilities: [
      "Unlink any personal Apple, Google, or Facebook sign-in connections before completing handover.",
      "Cooperate with verification prompts until the buyer confirms full recovery control.",
    ],
    troubleshooting: [
      {
        problem: "TikTok blocks changing phone or email immediately after login",
        solution:
          "TikTok applies temporary security cooldowns when logging in from a new device or location. Keep the escrow order open and complete the change once TikTok's security prompt clears.",
      },
    ],
    faqs: [
      {
        question: "Does TikTok have a 'Transfer Ownership' button for creator accounts?",
        answer:
          "No. Formal asset transfers exist only for TikTok Business Center assets; creator profiles require updating Account information, 2-step verification, and removing third-party logins and devices.",
      },
    ],
    officialLinks: [
      {
        label: "TikTok Help Center: Account Security & 2-Step Verification",
        url: "https://support.tiktok.com/en/safety-hc/account-and-user-safety/account-safety",
      },
      {
        label: "TikTok Business Help Center",
        url: "https://ads.tiktok.com/help/",
      },
    ],
    lastUpdated: "2026-12-17",
    lastVerified: "2026-12-17",
    needsAdminReview: [
      "Verify current TikTok mobile menu labels for 'Account information' and 'Manage devices' before publishing.",
    ],
    status: "draft",
    keywords: [
      "tiktok",
      "handover",
      "transfer",
      "2-step verification",
      "business center",
      "account safety",
    ],
    popular: false,
  },
  {
    id: "guide-linkedin-transfer",
    title: "LinkedIn Company Page Ownership Transfer",
    slug: "linkedin-company-page-ownership-transfer",
    shortDescription:
      "How to transfer LinkedIn Company Page Super Admin ownership safely without sharing personal LinkedIn credentials.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "LinkedIn",
    overview:
      "LinkedIn Company Pages are owned and managed through personal LinkedIn profiles assigned the 'Super Admin' role—you never need to hand over your personal LinkedIn login. Every LinkedIn Page must have at least one Super Admin at all times. To transfer ownership, the seller adds the buyer as a Super Admin first and then removes their own Super Admin access. Personal LinkedIn profiles themselves are tied to an individual and cannot be transferred via Page Admin roles. Hulu Market does not execute LinkedIn transfers; follow LinkedIn's official Super Admin workflow inside your escrow order.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before adding or removing Page admins.",
      "The buyer must have a personal LinkedIn account that is connected to the seller and already follows the LinkedIn Company Page.",
      "Verify the seller currently holds the 'Super Admin' role (regular Content Admins or Analysts cannot transfer ownership).",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Open Page Admin Settings",
        description:
          "On a desktop browser, open your LinkedIn Company Page in Super Admin View and navigate to Settings → Manage admins (or Admin tools → Manage admins).",
      },
      {
        stepNumber: 2,
        title: "Add the Buyer as Super Admin",
        description:
          "Click '+ Add admin', search for the buyer's personal LinkedIn profile, select the 'Super Admin' role (not Content Admin or Curator), and click Save.",
      },
      {
        stepNumber: 3,
        title: "Buyer Verifies Super Admin Access",
        description:
          "The buyer opens the Company Page and confirms they can view Super Admin View and access Settings → Manage admins.",
      },
      {
        stepNumber: 4,
        title: "Remove the Seller's Super Admin Role",
        description:
          "Once the buyer confirms Super Admin access, the seller (or the buyer as the new Super Admin) removes the seller's profile from Manage admins so only the buyer remains Super Admin.",
      },
    ],
    images: [],
    warnings: [
      "Content Admin, Analyst, and Curator roles do NOT grant ownership—only 'Super Admin' can manage admins and transfer full Page control.",
      "NEVER share your personal LinkedIn email, password, or verification codes in Hulu Market chat.",
      "Hulu Market cannot transfer LinkedIn Pages on your behalf. Do not mark an order complete until you confirm Super Admin status and removal of the seller.",
    ],
    buyerVerification: [
      "Open the LinkedIn Company Page → Settings → Manage admins and verify your profile is listed as 'Super Admin'.",
      "Confirm the seller's profile and any unknown third-party admins have been removed.",
    ],
    sellerResponsibilities: [
      "Ensure the buyer is added specifically as 'Super Admin' before stepping down.",
      "Remove your own Super Admin access promptly once the buyer confirms receipt.",
    ],
    troubleshooting: [
      {
        problem: "Cannot find the buyer's name when clicking + Add admin",
        solution:
          "LinkedIn requires the recipient to be connected to the Super Admin and to already follow the Company Page before they can be added as an admin.",
      },
      {
        problem: "Cannot remove the last Super Admin",
        solution:
          "LinkedIn blocks removing the final Super Admin. Add the buyer as a Super Admin and save first, then remove the seller.",
      },
    ],
    faqs: [
      {
        question: "Do I have to give away my personal LinkedIn account to transfer a Company Page?",
        answer:
          "No. Company Pages are managed via Super Admin roles assigned to personal profiles. Add the buyer as Super Admin and remove yourself.",
      },
    ],
    officialLinks: [
      {
        label: "LinkedIn Help: Add or Remove LinkedIn Page Admins",
        url: "https://www.linkedin.com/help/linkedin/answer/a541984",
      },
      {
        label: "LinkedIn Help: LinkedIn Page Admin Roles",
        url: "https://www.linkedin.com/help/linkedin/answer/a547364",
      },
    ],
    lastUpdated: "2026-12-17",
    lastVerified: "2026-12-17",
    needsAdminReview: [
      "Verify exact LinkedIn Help article IDs and current 'Manage admins' UI labels before publishing.",
    ],
    status: "draft",
    keywords: [
      "linkedin",
      "company page",
      "super admin",
      "ownership",
      "transfer",
      "manage admins",
    ],
    popular: false,
  },
  {
    id: "guide-x-handover",
    title: "X (Twitter) Account Handover & Security Transfer",
    slug: "x-twitter-account-handover",
    shortDescription:
      "How to hand over an X (formerly Twitter) account safely by updating email, phone, password, backup codes, and 2FA.",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "X",
    overview:
      "Standard X (formerly Twitter) accounts do not have a built-in multi-owner 'Transfer Ownership' button. Handover requires updating the account's registered email address, phone number, password, connected apps, and Two-Factor Authentication (2FA) inside X Settings while protected by Hulu Market escrow. Hulu Market does not perform X account handovers on behalf of users; never send raw passwords or 2FA codes through escrow chat.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order is locked before starting any handover.",
      "Prepare a buyer-controlled email address and authenticator app for 2FA enrollment.",
      "Disconnect any personal third-party OAuth apps or Google/Apple single sign-on links on the seller's side.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Update Registered Email & Phone Number",
        description:
          "Open X → Settings and privacy → Your account → Account information, replace the seller's email address and phone number with the buyer's verified details, and confirm via verification prompt.",
      },
      {
        stepNumber: 2,
        title: "Disconnect Linked SSO & Third-Party Apps",
        description:
          "Under Security and account access → Apps and sessions → Connected apps (and Connected accounts), revoke any personal seller apps or Google/Apple sign-in connections.",
      },
      {
        stepNumber: 3,
        title: "Reset Password, Update 2FA & Terminate Old Sessions",
        description:
          "Change the account password, configure buyer-controlled Two-Factor Authentication (Authentication app or Security key) with newly generated backup codes, and log out all other active sessions under Apps and sessions → Sessions.",
      },
    ],
    images: [],
    warnings: [
      "X does NOT provide a universal formal ownership-transfer button for standard accounts; changing credentials rapidly from a new IP may trigger temporary X security locks.",
      "NEVER share your X password, email login, SMS codes, or 2FA backup codes inside Hulu Market chat.",
      "Hulu Market cannot perform X handovers on your behalf. Do not mark an order complete until you verify email, phone, password, 2FA, and active sessions.",
    ],
    buyerVerification: [
      "Check Settings and privacy → Your account → Account information and confirm only your email and phone number are listed.",
      "Check Security and account access → Apps and sessions → Sessions and ensure all seller sessions are logged out.",
      "Confirm 2FA is active with your own authenticator app and you have saved fresh single-use backup codes.",
    ],
    sellerResponsibilities: [
      "Revoke personal OAuth apps and Google/Apple login links before completing handover.",
      "Cooperate with verification prompts until the buyer confirms full recovery control.",
    ],
    troubleshooting: [
      {
        problem: "X locks the account or blocks email/password changes after a new login",
        solution:
          "Automated security locks can trigger when a new device/IP updates credentials immediately. Keep the escrow order open and resolve via X's official verification prompts or contact Hulu Market Support.",
      },
    ],
    faqs: [
      {
        question: "Does X have a built-in role transfer like YouTube Brand Accounts or LinkedIn Pages?",
        answer:
          "No. Standard X accounts are single-login accounts and require updating Account information, password, connected apps, 2FA, and active sessions.",
      },
    ],
    officialLinks: [
      {
        label: "X Help Center: How to Use Two-Factor Authentication",
        url: "https://help.x.com/en/managing-your-account/two-factor-authentication",
      },
      {
        label: "X Help Center: Account Security",
        url: "https://help.x.com/en/safety-and-security/account-security-tips",
      },
    ],
    lastUpdated: "2026-12-17",
    lastVerified: "2026-12-17",
    needsAdminReview: [
      "Verify current X Premium / 2FA SMS restrictions and 'Connected accounts' menu labels before publishing.",
    ],
    status: "draft",
    keywords: [
      "x",
      "twitter",
      "handover",
      "transfer",
      "two-factor authentication",
      "2fa",
      "account security",
    ],
    popular: false,
  },
  {
    id: "guide-deposits-withdrawals",
    title: "How to Deposit Funds and Request Withdrawals",
    slug: "how-to-deposit-and-withdraw",
    shortDescription: "Submit a deposit receipt for wallet top-up and learn how withdrawal balance locking works.",
    categorySlug: "payments-and-deposits",
    categoryName: "Payments and Deposits",
    overview:
      "Your Hulu Market wallet tracks Available Balance and Locked Balance. Deposits are reviewed by admins before being credited, while withdrawals lock the requested amount immediately until processed.",
    beforeYouStart: [
      "Make sure you transfer funds using the official payment methods displayed on the Deposit page.",
      "Save a clear screenshot of your payment confirmation receipt.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Submit a Deposit Request",
        description:
          "Go to Deposit, select the payment method, enter the exact amount and reference code, upload your receipt screenshot, and submit.",
      },
      {
        stepNumber: 2,
        title: "Wait for Admin Approval",
        description:
          "Your deposit appears as Pending in Transactions until an administrator verifies the receipt and credits your wallet.",
      },
      {
        stepNumber: 3,
        title: "Request a Withdrawal",
        description:
          "Go to Withdraw, enter an amount up to your Available Balance, provide your destination account details, and submit.",
      },
    ],
    images: [],
    warnings: [
      "Never upload altered or duplicate payment screenshots.",
      "Locked funds in active escrow orders cannot be withdrawn until the trade is finalized.",
    ],
    troubleshooting: [
      {
        problem: "My deposit is still pending",
        solution: "Admin review takes place manually against your payment reference. Contact Support from Inbox if it remains pending unusually long.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["deposit", "withdraw", "wallet", "balance", "receipt", "payment", "telebirr", "cbe"],
    popular: true,
  },
  {
    id: "guide-escrow-lifecycle",
    title: "Understanding Escrow Chat Lifecycle & Admin Closure",
    slug: "understanding-escrow-chat-lifecycle",
    shortDescription: "How buyer confirmation, seller confirmation, and admin-only chat closure protect both parties.",
    categorySlug: "escrow-and-order-protection",
    categoryName: "Escrow and Order Protection",
    overview:
      "Hulu Market enforces a strict three-step escrow lifecycle so neither party can unilaterally close a trade or release funds prematurely.",
    beforeYouStart: [
      "Keep all trade proofs, screenshots, and questions inside the order's three-way Escrow Chat.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Buyer Marks Transaction Complete",
        description:
          "After receiving and verifying the channel or digital product, the buyer clicks Mark as Complete.",
      },
      {
        stepNumber: 2,
        title: "Seller Confirms Transfer",
        description:
          "The seller confirms transfer completion using Confirm Transfer.",
      },
      {
        stepNumber: 3,
        title: "Authorized Admin Closes the Trade",
        description:
          "Once both confirmations are recorded, an administrator closes the escrow chat (making history read-only) and releases the escrowed funds to the seller.",
      },
    ],
    images: [],
    warnings: [
      "Chat closure cannot happen before both buyer and seller confirmations are recorded.",
      "Once closed by an admin, the escrow chat becomes read-only for historical audit purposes.",
    ],
    troubleshooting: [
      {
        problem: "Why hasn't the chat closed after I confirmed?",
        solution: "Both the buyer and the seller must confirm first, followed by final administrator closure.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["escrow", "lifecycle", "three-way chat", "admin close", "confirm transfer", "locked balance"],
  },
  {
    id: "guide-digital-downloads",
    title: "Purchasing & Downloading Digital Products",
    slug: "purchasing-and-downloading-digital-products",
    shortDescription: "How reusable digital product orders, seller file deliveries, and secure downloads work.",
    categorySlug: "digital-products-and-downloads",
    categoryName: "Digital Products and Downloads",
    overview:
      "Digital products (Ebooks, Study Notes, Educational Documents, Templates, and Guides) are reusable inventory. Each buyer receives their own independent escrow order, chat, and secure file delivery.",
    beforeYouStart: [
      "Check the product's file format (PDF, DOCX, PPTX, ZIP, etc.) and description on its detail page.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Place a Digital Product Order",
        description:
          "Click Buy on the digital product page to lock the purchase price in escrow and open your private order chat.",
      },
      {
        stepNumber: 2,
        title: "Receive Seller File Delivery",
        description:
          "The seller uploads the digital files directly into your order's Delivery section inside Inbox.",
      },
      {
        stepNumber: 3,
        title: "Download & Inspect Files",
        description:
          "Click Download on each delivered file. Files are verified with SHA-256 integrity checks before reaching your device.",
      },
    ],
    images: [],
    warnings: [
      "Only download files delivered inside your Hulu Market Escrow Order panel—avoid unknown external download links.",
    ],
    troubleshooting: [
      {
        problem: "A delivered file shows as revoked or unavailable",
        solution: "Ask the seller in the escrow chat to upload a corrected delivery batch, or open a dispute if unresponsive.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["digital", "ebook", "pdf", "download", "delivery", "study notes", "templates"],
  },
  {
    id: "guide-account-security",
    title: "Protecting Your Hulu Market Account & Credentials",
    slug: "protecting-your-account-and-credentials",
    shortDescription: "Best practices for passwords, profile safety, and avoiding off-platform phishing attempts.",
    categorySlug: "account-and-security",
    categoryName: "Account and Security",
    overview:
      "Your account security protects both your wallet balance and your active escrow trades. Follow these core practices to stay safe.",
    beforeYouStart: [
      "Use a unique, strong password that you do not reuse on social media accounts or email.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Keep All Trade Communication On-Platform",
        description:
          "Use Hulu Market's Inbox Escrow Chat and Admin Support chat rather than unverified off-platform messages.",
      },
      {
        stepNumber: 2,
        title: "Verify Official Admin Actions",
        description:
          "Real admin approvals, deposit credits, and escrow closures are always reflected directly inside your Hulu Market Dashboard and Notifications.",
      },
    ],
    images: [],
    warnings: [
      "Never share your Hulu Market password, JWT token, or social media 2FA codes with anyone.",
    ],
    troubleshooting: [
      {
        problem: "I suspect unauthorized activity on my account",
        solution: "Contact Hulu Market Support immediately via Inbox → Admin Support or the official contact channels in the header.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["security", "password", "scam", "phishing", "2fa", "account", "safe"],
  },
  {
    id: "guide-disputes-support",
    title: "How to Open a Dispute & Contact Support",
    slug: "how-to-open-a-dispute-and-contact-support",
    shortDescription: "Submit an order dispute with supporting evidence or reach an admin through Support Chat.",
    categorySlug: "disputes-and-customer-support",
    categoryName: "Disputes and Customer Support",
    overview:
      "If an escrow order encounters non-delivery, mismatched metrics, or transfer issues, either the buyer or seller can open a formal dispute for administrator review.",
    beforeYouStart: [
      "Attempt to clarify the issue inside the Escrow Chat first and gather screenshots or proof if needed.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Open a Dispute from the Escrow Order",
        description:
          "In Inbox → Escrow & Orders, select the active processing order, open the Dispute form, choose a category, and explain the issue clearly.",
      },
      {
        stepNumber: 2,
        title: "Attach Supporting Evidence",
        description:
          "Upload clear screenshots or relevant documents (up to 3 files) so the reviewing admin can inspect the facts.",
      },
      {
        stepNumber: 3,
        title: "Respond to Admin Information Requests",
        description:
          "If the admin sets the dispute to Awaiting Information, submit follow-up details directly inside the order's Dispute panel.",
      },
    ],
    images: [],
    warnings: [
      "Opening a dispute does not automatically release or refund funds; an administrator reviews the evidence and resolves the case.",
    ],
    troubleshooting: [
      {
        problem: "I need general help unrelated to a specific order",
        solution: "Open Inbox → Admin Support to message a Hulu Market administrator directly.",
      },
    ],
    officialLinks: [],
    lastUpdated: "2026-12-16",
    status: "published",
    keywords: ["dispute", "support", "help", "admin", "evidence", "refund", "contact"],
  },
];
