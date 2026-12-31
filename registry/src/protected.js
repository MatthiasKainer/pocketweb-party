// Names nobody may claim on their own: well-known brands, banks, payment, government and
// service names, and the account words phishing uses. The operator can still `give` them.
// A BRAND of 5+ letters is also refused as a hyphen-separated part (paypal-login).
export const BRANDS=`paypal google apple amazon microsoft cocacola coca-cola pepsi visa mastercard netflix facebook instagram whatsapp
twitter tiktok youtube snapchat linkedin pinterest reddit telegram signal discord twitch spotify dropbox github gitlab
stackoverflow wikipedia mozilla firefox chrome android samsung huawei xiaomi sony nintendo playstation xbox steam epicgames
ebay alibaba aliexpress shopify etsy walmart costco ikea zalando otto lidl aldi rewe edeka tesco carrefour
stripe venmo cashapp zelle revolut wise klarna payoneer skrill neteller bitcoin ethereum coinbase binance kraken metamask
blockchain ledger trezor americanexpress amex discover capitalone citibank citigroup jpmorgan wellsfargo bankofamerica
goldmansachs morganstanley barclays hsbc lloyds natwest santander ing deutschebank commerzbank sparkasse postbank
volksbank raiffeisen unicredit intesa bnpparibas societegenerale creditagricole rabobank commonwealth westpac
usbank pnc truist schwab fidelity vanguard blackrock
irs hmrc usps fedex dhl ups royalmail deutschepost dpd hermes gls tnt canadapost
whitehouse europa gov-uk police interpol europol fbi cia nsa nasa unicef who-int redcross
bundesregierung finanzamt zoll arbeitsagentur
uber lyft airbnb booking expedia tripadvisor ryanair lufthansa easyjet emirates delta-air
adobe oracle salesforce sap cisco intel nvidia amd dell lenovo hp-inc ibm vmware zoom slack notion atlassian
cloudflare godaddy namecheap wordpress squarespace wix
whatsapp-web outlook hotmail gmail yahoo icloud protonmail proton gmx
tmobile vodafone verizon comcast telekom orange-fr telefonica
bmw mercedes audi porsche volkswagen toyota honda tesla ford
nike adidas gucci chanel prada rolex cartier louisvuitton
mcdonalds burgerking starbucks subway kfc dominos
disney hbo hulu primevideo paramount warnerbros universal
chatgpt openai anthropic claude gemini copilot
pocketweb
lego nestle unilever siemens bosch philips
bbc cnn nytimes guardian reuters bloomberg spiegel
docusign dropbox-sign wetransfer onedrive sharepoint
trustwallet opensea uniswap pancakeswap
hetzner ovh digitalocean heroku vercel netlify
okta lastpass bitwarden dashlane nordvpn expressvpn norton mcafee kaspersky avast
anydesk teamviewer`.split(/\s+/).filter(Boolean);
export const WORDS=`login log-in signin sign-in signup sign-up logon secure security account accounts verify verification
support helpdesk help-desk billing invoice payment payments wallet password reset recover recovery update confirm
official service customer customercare banking bank online webmail mailbox admin administrator authenticate
authentication validate unlock suspended alert warning refund claim reward prize giveaway lottery tax
checkout paynow checkin otp token credential credentials identity`.split(/\s+/).filter(Boolean);
export const PROTECTED=[...BRANDS,...WORDS];
