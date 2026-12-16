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
    id: "guide-telegram-transfer-draft",
    title: "How to Transfer Telegram Channel Ownership",
    slug: "how-to-transfer-telegram-channel-ownership",
    shortDescription:
      "Draft guidelines for safely transferring full Telegram channel ownership during an escrow trade (unverified draft).",
    categorySlug: "social-media-account-transfers",
    categoryName: "Social Media Account Transfers",
    platform: "Telegram",
    overview:
      "This draft guide explains the difference between adding a channel administrator and transferring full Telegram channel ownership. Because Telegram enforces strict security prerequisites (such as Two-Step Verification age requirements), verify current Telegram app requirements before publishing or performing a live transfer.",
    beforeYouStart: [
      "Confirm an active Hulu Market escrow order exists and funds are locked before starting any transfer.",
      "Ensure the seller's Telegram account has Two-Step Verification (2FA) enabled for the minimum duration required by Telegram.",
      "Ensure the current session on the seller's device meets Telegram's active session age requirement.",
      "Confirm the buyer is already a member/administrator of the channel if required by Telegram's transfer flow.",
    ],
    steps: [
      {
        stepNumber: 1,
        title: "Add the Buyer as an Administrator First",
        description:
          "Open Channel Info → Administrators → Add Admin, select the buyer's verified Telegram username, and grant administrator permissions. Note: Adding an admin does NOT transfer ownership yet.",
      },
      {
        stepNumber: 2,
        title: "Enable All Admin Rights & Locate Transfer Ownership",
        description:
          "In the buyer's administrator permissions screen inside Telegram, toggle all permissions on and look for the 'Transfer Channel Ownership' option at the bottom.",
      },
      {
        stepNumber: 3,
        title: "Complete the Ownership Transfer with Your Own 2FA Password",
        description:
          "Tap 'Transfer Channel Ownership' and enter your own Telegram Two-Step Verification password directly inside the official Telegram app. Never share this password with the buyer or anyone else.",
      },
    ],
    images: [],
    warnings: [
      "Adding someone as an Administrator is NOT the same as transferring Channel Ownership—an administrator can still be removed by the original owner until ownership is transferred.",
      "NEVER share your Telegram login verification code, account password, or Two-Step Verification (2FA) password with the buyer, seller, or anyone claiming to be support.",
      "Hulu Market cannot perform or automate Telegram channel transfers on behalf of customers. Transfers happen strictly inside the official Telegram app under three-way escrow chat supervision.",
    ],
    buyerVerification: [
      "Open the Telegram channel's Administrators list and confirm your own account displays the 'Owner' badge.",
      "Verify the previous owner no longer holds the 'Owner' role and remove any unwanted legacy administrators.",
    ],
    troubleshooting: [
      {
        problem: "The 'Transfer Channel Ownership' button is missing or disabled",
        solution:
          "Telegram typically blocks ownership transfer if Two-Step Verification was enabled too recently (often requiring 7+ days) or if the current device session is too new.",
      },
      {
        problem: "Buyer only sees Admin permissions instead of Owner",
        solution:
          "The seller only added the buyer as an admin and did not complete the 'Transfer Channel Ownership' confirmation inside Telegram.",
      },
    ],
    officialLinks: [
      {
        label: "Telegram Official FAQ",
        url: "https://telegram.org/faq",
      },
      {
        label: "Telegram Channel & Admin Documentation",
        url: "https://core.telegram.org/",
      },
    ],
    lastUpdated: "2026-12-16",
    status: "draft",
    keywords: ["telegram", "channel", "ownership", "transfer", "admin", "2fa", "two-step verification"],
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
