import { PrismaClient, Prisma } from "@prisma/client";
import { parse } from "csv-parse/sync";
import { resolveSeedOrgId } from "./seed-org";

const prisma = new PrismaClient();

const CLIENT_CSV_DATA = `ClientName,Sector,Location,ClientPOC1,Email,Mob,Designation,Address,City,Country,ClientPOC2,Email,Mob,Project TYPE,Onboarding dates,Billing cycle
Krishna,Hairstylist,Chennai,Priya,priyabalaji18@gmail.com, 98845 44022,Founder,,,,,,,1,25-Jan-2024,25th
Maalica Tamil,Lifecoach for women,Chennai,Padmashini,rmaalica@gmail.com,77089 00591,Assistant,"""MAALICA'S EVERGROWTH ACADEMY 

ROOM NO.G1, GROUND FLOOR, 8A, VOC 1st Main Rd, VOC Nagar, Kodambakkam, Chennai, Tamil Nadu 600024"""",,,,,,1,23-Mar-2024,
Ratul,Celebrity realestate / manager,Hyderabad,Ratul,ratulrc@gmail.com,99664 44484,,"Address :  Block B 605, Vishnu splendor, Street Number 1, Sri Nagar Colony, LIC Colony, Yousufguda, Hyderabad, Telangana, Hyderabad-500073,",,,,,,1,15-Apr-2024,1st
Dr.Sharmila ,Child Mental Health Coach,Chennai,,Drsharmilaanand@icloud.com,99999 83199,,"Dr. Vsi Estate, T1B, 7th Cross St, Phase 1, Phase II, Thiruvanmiyur, Chennai, Tamil Nadu 600041",,,,,,3,1-Jun-2024,1st
Jenifar,Stylist,Chennai,Jenifar,jenifar@gmail.com,96772 18440,,"20/8, Sir Thyagaraya Rd, Pondy Bazaar, T. Nagar",,,,,,1,28-Jun-2024,20th
Priyan,Clothing entrepreneur,Chennai,Priyan,priyanthan95@gmail.com,89399 35317,Founder,"CURATE,No:22/19, 45th street, 9th Avenue , Ashok Nagar ,Chennai - 600083",,,,,,1,14-Aug-2024,20th
Gokul,Gym trainer,Chennai,Abhimanyu," karthicklee1905@gmail.com
fitness.gokul@gmail.com", 99442 62696,,"""1ST FLOOR, PLOT NO 131, Em El Em Complex, 70 Feet
Scheme Road, Mahalinga Puram, Chennai, Chennai, Tamil
Nadu, 600034"""",,,Abhi,,86800 03929,1,30-Aug-2024,20th
Vetri,Travels and tourism ,Chennai,,,70109 25747,,"801, 1st St, G Block, Ranganathan Garden, Anna Nagar, Chennai, Tamil Nadu 600040",,,,,,1,30-Aug-2024,
Priya Balaji,Heritage Arts,Chennai,Priyabalaji,priyabalajisankalp@gmail.com, 73585 44438,," 57/2, First Floor, KB Dasan Rd, opp. to Hdfc bank, Alwarpet, Chennai, Tamil Nadu 600018",,,,,,1,10-Sep-2024,20th
Sandra,Makeup Artist,Chennai,Jeffrey,,98847 49840,,"SANDRA LUCY
No 16/2,31/2 pedariyar koil street,
George Town, 
Behind Bharathiar arts and science college,
Chennai -600001",,,,,,1,26-Sep-2024,20th
Sakthi,Relationship consultant,Chennai,Vennila,,97863 50283,,"Falt no.58, Brindhavan Nagar 2nd street, valasaravakkam,Chennai-600087",,,,,,1,6-Oct-2024,1st
Keshav,Entrepreneur,Hyderabad,Sreekanth," keshav@equal.in
sreekanth@equal.in",88854 48602,Personal Secretary,"Aparna House, road no 1 Banjara hills next to GVK one Mall, Banjara Hills Rd Number 1, Hyderabad, Telangana 500034",,,,,,1,26-Oct-2024,1st
Affhan Shipping ,IMPEX,Chennai,Jamil,Jamil@gimal.com,96981 56247,Manager,"No.69/46, Appavoo Tower, West Madha Church Road, Near by Harbour Gate No : 3, Royapuram , Chennai - 600 013. TAMIL NADU , INDIA",,,,,,4,26-Oct-2024,25-Jun-2025
Madhu,Love Coach,Bombay,,Madhulakhlan@gmail.com,99666 59684,,,,,,,,3,29-Nov-2024,1st
Dr.Karthick,Fertility Doctor,Chennai,Dr.Karthick,Marketing@gunasekaranhospital.com,98842 98666,Founder,"WISHING HEALTH
N0.1, Crescent Park St, T. Nagar, Chennai, Tamil Nadu 600017
Gst no = 33AACFW2704R1ZX",,,,,,1,2-Jan-2025,1st
Maheshwari,Entrepreneur,Coimbatore,Maheshwari,md@zoycare.in,98434 27071,,"ZOYCARE HYGIENE PRIVATE LIMITED 
SF NO:649/3B2,INDIRA NAGAR,PALLADAM ROAD,BEHIND TAMILNADU THEATRE,VEERAPANDI POST,TIRUPUR-641605, TAMILNADU,INDIA.",,,,,,3,4-Jan-2025,1st
Manju,Fittness coach,Chennai,"Manju , Santhoshini",talktous.bfit@gmail.com,9962285574,,"D Manjula 4/3, Parthiban Street, Rajaji Nagar,Villivakkam, Chennai – 600049",,,,,,1,9-Feb-2025,1
Jamu Organics,Skin and haircare,Chennai,Ram priya,info@jamuorganics.com,98655 56767,,,,,,,,3,24-Feb-2025,25th
Gopal krishnan,1Cr Coach,Coimbatore,"Gopal, Manoj,Vignesh",gk@visualmarketer.com,6374 504 229,,"32/1-C FIRST MAIN ROAD, Anna Nagar,
Peelamedu, Coimbatore
Nearby Landmark: National Model School
PIN Code: 641004",,,,,,3,6-Mar-2025,1st
Bharathidasan,,Coimbatore,Bharathidasan,connect@growthpartners.agency,97904 86948,,"Kurunthogai Media LLP
60 B PRIYA NAGAR,TELUNGUPALAYAM
COIMBATORE Tamil Nadu 641039
India",,,,,,1,22-Apr-2025,1st
Santhoshini,Psychology,Chennai,Santhoshini,contact.vcounsel@gmail.com,9176166688,,"4/3, Parthiban Street, Rajaji Nagar, Villivakkam, Chennai - 600049
",,,,,,1,23-Apr-2025,
Srinidhi,NLP practitioner,,,,,,,,,,,,3,5-May-2025,
Sakthivel Paneerselvam,Guerrilla Marketing,Chennai,Manjunath,psakthi.13@gmail.com,  97915 18657,Founder,"2/116, First Main Road, Moovendhar Nagar, Ashok Brindavan, Iyyappanthangal, Chennai, Tamil Nadu",,,,,,1,31-May-2025,1st
Sona,Life Coach,Chennai,Sona,bhattadsona@gmail.com,90940 41933,,"No.101,Perambur Barracks Road, Doveton Chennai - 600007",,,,,,3,31-May-2025,1st
Sravanthi,Dentist,Chennai,Sravanthi,,97101 17777,,"Dr. Sravanthi 
EXPERT DENTAL CARE
•no.1 , Harleys road , Davidpuram 
kilpauk ,chennai 600010
 Ph: 9710117777
Land mark - TELC Arulnathar church",,,,,,3,10-Jun-2025,
Rishi V,Agri tech professional,Coimbatore,Rishi,rishinandhana@gmail.com,9381936356,CMO - Chief marketing officer,"Kovai Classic Industries
13/124, Codissia Industrial Park,
Karichipalayam,
Vagarayampalayam,
Coimbatore,
Tamil Nadu - 641659.",,,,,,4,16-Jun-2025,
Abishek rao,serial entrepreneur,Chennai,,kvsoccer@gmail.com,9566000555,Founder,"Narayana pearls India pvt ltd
BA14&15, Kasi arcade complex basement,
116, Thyagaraya road, T.Nagar, Chennai - 600017
GST : 33AADCN8480D1ZJ",,,,,,1,4-Jul-2025,1st
Priyatawde,Manifestation coach,Bombay,Priyatawde,priyatawde09@gmail.com,9764718955,Founder,"Priya Tawde Learning Academy

1st Floor,
B 101,
Nav Indra prastha CHS,
Salvi Chowk,
Mithagar Road,
Mulund East,
Mumbai
Dist : Mumbai Suburba
State : Maharashtra
pin : 400081",,,,,,1,10-Jul-2025,1st
Shiba,Doctor , Chandigarh ,,shibamittal@gmail.com,,,"Floor No.: FIRST FLOOR
Building No./Flat No.: SCO NO. 174-175
Road/Street: Madhya Marg
Nearby Landmark: Hair Masters Unisex Salon
Locality/Sub Locality: Sector 9C
City/Town/Village: Chandigarh
District: Chandigarh
State: Chandigarh
PIN Code: 160009",,,,,,1,16-Jul-2025,1st
Ashok,Business consultant ,Tirupur,Ashok,ahokramcse@gmail.com,95005 86601,,"49, Bharathi Street, Valipalayam Extn, Tiruppur - 641 601",,,,,,3,27-Jul-2025,15th 
Ramya Ajandan,,,,,,,,,,,,,,28-Jul-2025,
Dr. Aruna,Gyneocologist,Chennai,Haider,agm_ops@a4hospital.com,9566245606,Founder,"A4 Hospital & Fertility Centre Private,
No.10/1,
Radha Krishnan Salai,
Valasaravakkam,
Chennai, Tamil Nadu - 600087",,,,,,6,1-Aug-2025,1st
Dr.Ramya,Doctor    ,Chennai,,Hems1991@gmail.com ,91 97901 59569,,"Eco Doctor Organics LLP
No 6, Avvai Shanmugam Salai 2nd Lane, Royapettah, Chennai - 600014
9677155811/ 6381783686",,,,,,1,16-Aug-2025,15th
Roshan,Habit coach,Chennai,Roshan,antonyroshan.511@gmail.com,9841624333,,,,,,,,1,24-Aug-2025,
Dr. Deepthi,Doctor,Chennai,Dr. Deepthi,Dr.DeepthiJammi@gmail.com,7338771733,Doctor,"Address: No.14, Jagadeeswaran street, T.Nagar, Chennai",,,,,,3,29-Aug-2025,
Saranya ,Fashion designer,Singapore,Saranya ,sara.naresh30@gmail.com,6594547340,Founder,"#06-24, 3 A Gardens@bishan,
Sin min lane,
Singapore - 575575.",,,,,,1,5-Sep-2025,
Indhu,Life coach,Chennai,Indhu,lifecoach.drindhu@gmail.com,9840015954,Life coach,"old no. W54/2, w 8/2, Anna Nagar 3rd Main Rd, W Block, Anna Nagar, Chennai, Tamil Nadu 600040",,,,,,1,18-Sep-2025,
Ashik,Real Estate Expert,Palayamkottai,Ashik,ashikrahmanmk2429@gmail.com,9940204223,Real Estate Expert,"12A, 2 street,nd
Rajkamal Nagar,
Palayamkottai,
Tirunelveli,
Tamil Nadu 627002",,,,,,12,22-Sep-2025,
Dr. Arvind,Cardiology ,Chennai,Aravind,aravind@armoraa.com,9944800006,Founder,"ARMORAA HEALTH SOLUTIONS LLP, Third Floor, NO. AI 73,
Plot No.2462, Nivritti, AI Block,
5th Street, Shanthi Colony,
Anna Nagar, Chennai,
Tamil Nadu - 600040.",,,,,,1,26-Sep-2025,
Selva Ganesh,,,,,,,,,,,,,3,30-Sep-2025,
Heart and Mind,,Coimbatore,"Trisha, Deva",connect@heartandmind.in,6381760365     7904600000,,"6/62 North Street,
22 Nanjundapudam,
Chinnathadagam post,
Coimbatore - 641108.",,,,,,1,6-Oct-2025,1st
Afzal,IMPEX,Chennai,Jamil,Jamil@gimal.com,96981 56247,Manager,"No.69/46, Appavoo Tower, West Madha Church Road, Near by Harbour Gate No : 3, Royapuram , Chennai - 600 013. TAMIL NADU , INDIA",,,NA,NA,NA,3,16-Oct-2025,1st
Maalica English,Lifecoach for women,Chennai,Padmashini,rmaalica@gmail.com,77089 00591,Assistant,"""MAALICA'S EVERGROWTH ACADEMY 

ROOM NO.G1, GROUND FLOOR, 8A, VOC 1st Main Rd, VOC Nagar, Kodambakkam, Chennai, Tamil Nadu 600024"""",,,,,,1,,
Sai Karthick,Construction expert,Chennai,Sai karthick,,99001 10105,,"Plot No.17, Door No.D2, First Floor, 1st Street, Sowmiya Nagar, Perumbakkam, Chennai-600100.",,,,,,1,,
Velumani ,Doctor and Entrepreneur,Coimbatore,Diana,diana@velumani.com,9942704983,,,,,,,,1,,
Alfred,Entrepreneur,Chennai,,,,,,,,,,,1,,
Kennet,Entrepreneur,Chennai,,,,,,,,,,,1,,
Sanjay ,,,,,,,,,,,,,1,,
Deepthi,,,,,,,,,,,,,1,,`;

type SeedPointOfContact = {
  name: string;
  email: string | null;
  phone: string | null;
  designation: string | null;
};

const clientCsvColumns = (header: string[]) => {
  const counts: Record<string, number> = {};
  return header.map((col) => {
    const current = (counts[col] ?? 0) + 1;
    counts[col] = current;
    return current > 1 ? `${col}_${current}` : col;
  });
};

const sanitizeString = (value?: string | null) =>
  value ? value.replace(/\s+/g, " ").trim() : "";

const sanitizePhone = (value?: string | null) =>
  sanitizeString(value).replace(/[^0-9+]/g, "");

const sanitizeEmail = (value?: string | null) =>
  sanitizeString(value).toLowerCase();

const normalizeProjectType = (value?: string | null) => {
  const cleaned = sanitizeString(value);
  if (!cleaned) return "1-month";
  const numeric = parseInt(cleaned, 10);
  if (Number.isNaN(numeric)) {
    const lower = cleaned.toLowerCase();
    if (lower.includes("12") || lower.includes("year")) return "12-months";
    if (lower.includes("6")) return "6-months";
    if (lower.includes("3")) return "3-months";
    return "1-month";
  }
  if (numeric >= 12) return "12-months";
  if (numeric >= 6) return "6-months";
  if (numeric >= 3) return "3-months";
  return "1-month";
};

const parseOnboardingDate = (value?: string | null) => {
  const cleaned = sanitizeString(value);
  if (!cleaned) {
    return null;
  }
  const parsed = new Date(cleaned);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
};

const buildAddress = (record: Record<string, string>) => {
  const parts = [record.Address, record.City, record.Country, record.Location]
    .map((part) => sanitizeString(part))
    .filter(Boolean);
  return parts.join(", ") || "";
};

async function main() {
  console.log("🌱 Starting client data seeding...");

  // Seeds bypass the tenant extension, so organizationId must be set here.
  const organizationId = await resolveSeedOrgId(prisma);

  const parsedClients = parse(CLIENT_CSV_DATA, {
    columns: clientCsvColumns,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
  }) as Array<Record<string, string>>;

  let createdCount = 0;
  for (const [index, row] of parsedClients.entries()) {
    const primaryContactName = sanitizeString(row.ClientPOC1);
    const secondaryContactName = sanitizeString(row.ClientPOC2);
    const primaryEmail = sanitizeEmail(row.Email);
    const secondaryEmail = sanitizeEmail(row.Email_2);
    const primaryPhone = sanitizePhone(row.Mob);
    const secondaryPhone = sanitizePhone(row.Mob_2);
    const designation = sanitizeString(row.Designation);

    const pointsOfContact: SeedPointOfContact[] = [];

    if (primaryContactName || primaryEmail || primaryPhone) {
      pointsOfContact.push({
        name: primaryContactName || "Primary Contact",
        email: primaryEmail || null,
        phone: primaryPhone || null,
        designation: designation || null,
      });
    }

    if (secondaryContactName || secondaryEmail || secondaryPhone) {
      pointsOfContact.push({
        name: secondaryContactName || "Secondary Contact",
        email: secondaryEmail || null,
        phone: secondaryPhone || null,
        designation: null,
      });
    }

    const onboardingDate = parseOnboardingDate(row["Onboarding dates"]);
    const billingCycleRaw = sanitizeString(row["Billing cycle"]);

    const clientId = `seed-client-${index + 1}`;
    const clientEmail = primaryEmail || `client-${index + 1}@placeholder.local`;
    const clientPhone = primaryPhone || secondaryPhone || null;

    const createData: Prisma.ClientUncheckedCreateInput = {
      id: clientId,
      organizationId,
      name: sanitizeString(row.ClientName) || "Unknown Client",
      email: clientEmail,
      company: null,
      phone: clientPhone,
      address: buildAddress(row) || null,
      niche: sanitizeString(row.Sector) || "General",
      teamId: null,
      pointsOfContact: pointsOfContact as Prisma.InputJsonValue,
      invoiceFormat: normalizeProjectType(row["Project TYPE"]),
      startDate: onboardingDate ?? null,
      isActive: true,
    };

    const updateData: Prisma.ClientUncheckedUpdateInput = {
      name: { set: createData.name },
      company: { set: createData.company },
      phone: { set: createData.phone },
      address: { set: createData.address },
      niche: { set: createData.niche },
      teamId: { set: createData.teamId },
      pointsOfContact: createData.pointsOfContact,
      invoiceFormat: { set: createData.invoiceFormat },
      startDate: { set: createData.startDate },
      isActive: { set: true },
    };

    const client = await prisma.client.upsert({
      where: { id: clientId },
      update: updateData,
      create: createData,
    });

    const billingCycle =
      billingCycleRaw && billingCycleRaw.toLowerCase() !== "na"
        ? billingCycleRaw
        : null;

    if (billingCycle) {
      await prisma.$executeRaw`UPDATE "clients" SET "billingCycle" = ${billingCycle} WHERE "id" = ${client.id}`;
    }

    createdCount += 1;
  }

  console.log(`✅ Seeded/updated ${createdCount} clients from CSV.`);
}

main()
  .catch((e) => {
    console.error("❌ Client seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
