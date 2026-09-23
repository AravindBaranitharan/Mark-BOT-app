import { PrismaClient, Prisma, UserRole } from "@prisma/client";
import { parse } from "csv-parse/sync";
import { resolveSeedOrgId } from "./seed-org";

const prisma = new PrismaClient();

const ACTIVE_STAFF_CSV = `Kennet alphy,Core Team
Alfred Joshua,Core Team
Sanjay,Core Team
Deepthi,Core Team
sandilyavasan,Sentinels
Encilatra,Operations
Senthilnathan,Alpha
Mathi,Sentinels
Jeeva,Sentinels
Naganandhini,Mastermind
Saadurya,R&D
Yuvashree,Business Developement
Sharon Micheal,Delegates
Praveen,Mastermind
Pownkumar,Alpha
Ignatius,Delegates
Guru,Designing
Abinaya,Sentinels
Nirmita,R&D
Surya,Delegates
Dhaha hussain ,Delegates
Teressa,Admin
Eshwar,Delegates
Narayanan,Finance
Dev,Alpha
Udhay,Alpha
Arun SK ,Delegates
Aparna,SMM
Vinoth,Alpha
Sharon Sahana,Business Developement
Sivakumar,Alpha
Arjun  S,Sentinels
Dhanush ,Videography
Gokul ,Sentinels
Ganesh ,Delegates
Dravid,Alpha
Anto,Mastermind
Bhuvaneshwari,SMM
Asmitha,Designing
Praveen Videographer,Videography
Dharshan,Business Developement
Arjun R ,Sentinels
Leroy,Operations
Adhilakshmi,R&D`;

const STAFF_DETAILS_CSV = `Timestamp,Full Name,Phone Number ,Email Address,Date of Birth,Blood Group,Gender,Father's Name,Father's Occupation,Mother's Name,Mother's Occupation,Residential Address,Date of Joining ,Current Role,Who are you reporting to?,Educational Level,Pan Card Number,AADHAR Card Number,Marital Status,Emergency Contact Name,Emergency Contact Relationship ,Emergency Contact Phone Number ,Mention 3 areas of interest,What skill would you like to grow in next 1 year? (Mention one),I acknowledge that the information provided is accurate and complete.
3/18/2025 17:49:29,A R Vinod Kumar,7397387173,arvinodkumar.93@gmail.com,29-Mar-1993,A1+VE,Male,N Raj Kumar,Self Employed,R Sri Devi,Homemaker,"No:111, Main Road ,Kamaraj Nagar, Avadi, Chennai-600071",3/3/2025,Project Manager,Ency,Graduate,BEBPV2151M,558033930665,Single,N Raj Kumar,FATHER,9840602752,"Photography, travelling, learning",Building leadership skills,Yes
7/24/2024 18:14:58,Abhishek S,9743301920,abhishekabhi267203@gmail.com,20-Mar-2004,B+,Male,Shiva M,Working Professional,Kamakchi ,Working Professional,#37/57 Vijayaragapuram saligrama Chennai ,"March 6, 2024",Editor ,Sanjay Kevin ,Higher Secondary,EZPPA2972F,418709638142,Single,9743301920,Mother ,9880901625,VFX 3d model and video editing ,Nuke,Yes
7/22/2024 20:21:20,Abinaya Krishnan ,8838240052,abi.shobana@gmail.com,28-Dec-1997,O+ve,Female ,Radhakrishnan E,Self Employed,Shobana Mohan,Working Professional,"No:138/ 61, Raj Prabha Flats, B1, 1st. Floor, Vanniyar Street, Choolaimedu, Chennai -600 094.","July 22, 2024",Junior Creative Director ,Sam,Post Graduate,ENZPA5078Q,488801480353,Single,Shobana Mohan ,Mother,7904710188,"Public speaking, Performing Arts, Culinary, ",Content Creation (public speaking),Yes
7/2/2025 20:04:50,Abinaya Murugan ,7448781930,nabi97500@gmail.com,25-Mar-2004,O+,Female ,Murugan R.c,Working Professional,Annakamu.M,Working Professional,"W9, kallar Hss Road markkayan kottai Uttamapalyam 
then i - 625533",6/2/2025,Content writer ,Deepthi ,Graduate,GBIPA8122G,616149144923,Single,Annakamu,Amma , 76958 75127,"Project management, content writing, editing ",People management ,Yes
9/16/2025 11:51:34,Adhilakshmi M,8838378117,adhilakshmi6102@gmail.com,10/6/2002,O-ve,Female ,Munusamy,Working Professional,Gajavalli M,Homemaker,"44, Chandrasekar Nagar, Kodungaiyur, Chennai -118",9/1/2025,Reasearch and Development Associate ,Madhan,Graduate,-,423873058902,Single,8838378117,-,-,"Artificial Intelligence I, Data Science, software development ",Artificial intelligence ,Yes
8/7/2025 17:06:10,ANTO POCKISHARAJ.I,9159330151,antothefirst@gmail.com,11-Aug-2000,B+ve,Male,IRUDAYANIRMALRAJ,Working Professional,SAGAYAMARY,Homemaker,"4/99 Sagayamatha street,anniyur via, Villupuram dis, Tamil Nadu 605 202",7/12/2025,Executive video editor,Sanjai,Post Graduate,CYHPA3181M,9850 1026 3057,Single,Nirmal (Dad),7868846020,9486416791,"Social media Handling, marketing, photography and videography ",Crowd management ,Yes
2/25/2025 15:20:41,Aparna,8778119526,31kaparna@gmail.com,31-Mar-2003,O+ve,Female ,Kamaraj ,Self Employed,Jeyanthi ,Homemaker,"Permenent Address: 2-D/492 Pasumpon street, Thiruppalai, Madurai - 625014.

Current Address: 6/28, Annie's home
Canal road, Ranganathapuram, Thiruvanmiyur, Chennai - 600041.",2/24/2025,Social media manager ,Naaganandhini ,Graduate,N/A,7240 4546 0603,Single,Kanmani ,Sister ,9360593887,"Editing, Social Media Managing, and Content ",Social Media Growth Strategies,Yes
7/2/2025 16:07:35,Ashis Chettri ,8116854131,chettriasu28@gmail.com,28-Aug-2003,A+,Male,Hemraj Chettri ,Business,Panita Rai,Homemaker,"Upper Rabek Reshap , ladam khasmahal, Darjeeling ",6/1/2025,Videographer ,Page3 knk ,Diploma,CBNPC6912P,828360591212,Single,Sangita chettri ,Sister,7584834852,"Photography 
Listening to Music 
Travelling ",Videography skill and editing ,Yes
8/8/2025 10:38:24,Asmitha Murugesan,8524057585,asmitha2127@gmail.com,21-Nov-2000,B+,Female ,Murugesan,Working Professional,Sarala,Working Professional,"No 50A, Thiruvalluvar Nagar,
Gummidipoondi. 
691201",8/8/2025,Visual creative designer,Enci,Graduate,HJOPM6416G,7424 4457 6212,Single,Sarala M,Mother,8220155385,"Creating illustrations, designing posters, designing children story books",Photoshop,Yes
7/14/2025 15:11:45,Bhuvaneshwari Anbukarasan,9944467303,bhuvana31099@gmail.com,3-Oct-1999,A+,Female,Anbukarasan,Self Employed,Mohana,Homemaker,"Parvathi amman illam, kuppusamy nayakar street, Guduvanchery 603202",7/14/2025,Social Media Executive,Encilatra,Post Graduate,DNGPA7022G,532723997661,Single,9092901915,Cousin ,Naveen,"Social media, poster design, Video editing",Social media,Yes
8/8/2025 8:19:09,Darius prarthana D ,6383479047,prarthanadarius@gmail.com,19-Jul-2004,B+,Female ,David Williams P,Business,Supriya J,Self Employed,"8/27, 2nd Street Avvai Nagar Kolathur Chennai 99 ",6/30/2025,Content writer ,Deepthi,Graduate,IOZPD2142P,670689634029,Single,Supriya,Mother ,9840601541,"Writing, AI development, Editing",Writing skills,Yes
7/24/2024 16:58:49,Deepthi Jay,6380145205,deepthijofficial@gmail.com,7-Sep-1997,O positive ,Female ,Jayamohan P,Self Employed,Sunita,Working Professional,"Fashion dry cleaners 166, pycrofts road, Royapettah, Chennai 600014, opp express avenue","August 1, 2023",Writer,Alfred Joshua,Graduate,EZMPD0633K,4810 9595 8772,Single,Sunita ,Mother ,+91 98849 24929,"Book Ghostwriting, email marketing, pitch creation",Email marketing and copywriting ,Yes
9/15/2025 16:44:59,Dhanush Prakash O,6382968751,dhanushprakashdp@gmail.com,4/10/2002,O-ve,Male,Oiel Arasan O,Working Professional,Anna Lakshmi S,Homemaker,"D.N.2/147, Nagamalai Adivaram, Keelamattaiyan, Vadipatti, Madurai.",4/23/2025,Videography Head,Sanjay S,Graduate,AEVPO5788G,668713696500,Single,Siddharthan,Brother,7812828146,"Cinematography, Puzzles, Science",Editing,Yes
7/2/2025 16:12:38,Dravid,9043158627,thamizhdravid0611@gmail.com,6-Nov-2004,AB+,Male ,Purushothaman ,Self Employed,Kalyani,Self Employed,"4/1,pillaiyar kovil street,T.Athipakkam , tirukovilur Taluk, Kallakurichi district ",6/1/2025,Executive content writer ,Team Alpha,Graduate,HGEPD5950H,800204401451,Single,Purushothaman ,Father ,9566700410,"SEO
Google and Meta Ads
Marketing 
",Full stack Digital marketer ,Yes
7/23/2024 13:21:07,Encilatra Roshane Maharasi ,7397458253,encilatra26@gmail.com,26-Jan-1999,A1+ve,Female,S.Rajesh,Self Employed,Georgr Fareeda,Homemaker,"No-54, AGS Nagar , Old pallavaram, chennai-600117","January 23, 2024",Project Manager,Alfred,Graduate,AEYPE3160R,405986919109,Single,George Fareeda,Mother,9790903679, Organizing,Leadership and Team Management,Yes
11/18/2024 16:16:09,Eshwaran.V,7010627937,,"No.112 Srineevasan nagar, Chennai.",3-Jan-2001,O+,Male,S.Vigneshwaran,Business,Vanitha ,Working Professional,"No.112, Srinivasan nagar, Chennai",11/3/2024,Social midea manager,Alfred & kennet,Graduate,BVMPV4719B,543675919241,Single,9884462204,Mom,9361666718,"1. Business 
2. Skill development
3. Content creation 
4. Travelling 
5. Exploring 
",Skill development ,Yes
8/13/2025 23:17:38,Gokul.T,7812866933,gokult0819@gmail.com,8-Sep-2003,B+,Male,Thanigachalam,Working Professional,Kalaivani,Self Employed,333 iyan Thiruvalluvar nagar (veppambattu),5/9/2025,Video editer,Sanjay ,Graduate,EGPPG0417Q,7 5 3 3 8 0 0 6 3 6 1 0,Single,7812866933,77084 49271,93616 25543,"Dance,edit, acting",AI video editer,Yes
7/27/2024 21:59:36,Jaswant B,7550175711,jasjaswant91@gmail.com,27-Mar-2003,B+,Male,S Baranidharan ,Business,B Asha,Homemaker,"46/104 Mallan Ponappa St,Triplicane,Chennai-05","March 1, 2024",Editor ,Sanjay & Kevin,Graduate,HSKPB8497R,859004800783,Single,Asha B,Mother,9791113011," VIDEO GAMES,MOVIES,TRAVEL",Game designing ,Yes
7/27/2024 13:29:55,Ludy Gershom,9080645668,Ludygershom47@gmail.com,26-Jul-1999,O+,Male,A Irudayaraj ,Business,Geraldin ,Homemaker,17/18 Madhava Perumal street Alandur,"July 1, 2024",Video Editor,Sanjay,Graduate,AZUPL3528K,662232527542,Single,Irudayaraj,Father,9342392208,To improve video editing,A film Editor,Yes
11/7/2024 15:27:18,Mohana.P,9566703568,mohanashankar064@gmail.com,14-Jun-2005,"O""-ve""",Female ,Patcheappan.K,Business,Sarala.P,Homemaker,"No:14, ilango adgal st, Tamilthaai nagar, Puducherry 605001",11/6/2024,Content Writer ,Deepti,Higher Secondary,JCVPM8720H,9768 2019 3092,Single,Patcheappan,Father,9003532210,"Content writing, Finance, Branding ",Content writing ,Yes
7/24/2024 17:27:12,Naganandhini.S,9080430309,harsinisriram2000@gmail.com,27-Jan-2003,O+,Female,Sriram P. V,Self Employed,Jayalakshmi. S,Self Employed,"No. 3, eswaran 1st street, pammal, chennai-600075","April 1, 2024",Social media manager,Alfred,Graduate,FGWPR6729A,878056019494,Single,Jayalakshmi,Mother,9080410448,"Organization
Learning about tools
Build a team",Organization,Yes
8/8/2024 14:13:55,Nirmita Manoj,7358013058,manojnirmita@gmail.com,8-Aug-2000,O+ve,Female,Manoj Madhavan ,Business,Shaheena Manoj,Working Professional,"A-13, Sree Prasad Apartments, Juswanth Nagar, Mugppair West, Chennai 600037","August 7, 2024",Project Manager,Ency,Graduate,FMRPM5356R,7565 7350 1575,Single,Manoj Madhavan ,Father,9791086556,"Management, Digital marketing strategies and communication ",Management,Yes
9/25/2024 18:52:03,P.Dhaha hussain ,8124047304,hussaindhaha307@gmail.com,31-May-2003,B Positive ,Male ,Driver ,Self Employed,P.mydeen fathima,Homemaker,Kanu nagar 8th Street nesapakkam chennai,"September 23, 2024",Video editor ,Sanjay,Graduate,BWYPH6580H,873356033954,Single,Peer khan,Dad,8270468717,2d animation & videography ,Video editing ,Yes
7/25/2024 17:38:07,Poojasri.k,6379477986,poojaramesh0884@gmail.com,30-Nov-2000,B+,Female ,Karvannan.k,Working Professional,Sasikala.k,Homemaker,"No:4/11, senthil nagar, 2nd Street, arumbakkam, Chennai 106","April 8, 2024",Client successor ,"Ency, alfred ",Graduate,EREPP2293D,572683057816,Single,Sasikala,Mother,8072650539,"Ai powered tool, data analytics, social media ",Skills to balance multiple tasks ,Yes
8/6/2024 14:32:59,Pownkumar.V,6369977847,pown1276@gmail.com,16-Jun-2004,B-ve,male,Vadivel.A,Self Employed,Alamelu.V,Self Employed,"3rd street ,vijayaragavapuram,chennai-600093","June 26, 2024",editor,kevin & sanjay,Diploma,CJFPV6742J,686838356352,Single,VENGADAJALAM.V,BIG BROTHER,6382424409,"JAPAN,AMERICA,ARPAKKAM",VFX,Yes
7/27/2024 22:02:30,Praveen Kumar S,9342593628,sppraveen628@gmail.com,23-Jul-2004,B positive ,Male ,Srinivasan P,Working Professional,Kannagi S,Homemaker,No 31/44 Rajaji Street Mahatma Gandhi Nagar tharamani Chennai ,"May 27, 2024",Editor ,Sanjay ,Graduate,QWJPS8172Q,864495927649,Single,Kannagi S ,Amma,8667264148,"Dance, badminton, movies ",Nill,Yes
9/15/2025 16:47:46,Praveen Kumar S,9342509019,praveensuresh0210@gmail.com,12/28/2003,B+ve,Male,Suresh ,Working Professional,Selvi,Homemaker,No:07 padavettuamman kovil street Vaiyavoor ,7/7/2025,Executive videographer ,Dhanush Prakash ,Graduate,TCFPS2659R,3559 5883 3072,Single,Saritha ,Aunt,+91 96260 58677,Volleyball videographer Travel,Videography ,Yes
7/27/2024 13:25:33,Rajeswaran ,7358460382,rajeswaran.d.n@gmail.com,20-Jun-2002,B+ve,Male ,Neelakandan.D,Self Employed,Sasikala.N,Homemaker,"No.15, sundari illam,T.V.S Nagar,padi, Chennai -600050","January 23, 2024",Video editor ,Sanjay/kevin,Post Graduate,Nil,8067 2574 9717,Single,Neelakandan ,Father,9444760790,Editing/managing the team/cinematography ,Managing the team ,Yes
2/20/2025 17:51:28,S K Arun,7550374839,skarun432@gmail.com,25-Apr-2001,B+ve,Male,S.Karunanithu,Self Employed,K.Vedhanayagi,Homemaker,"52,Sree Sai Homes Apartments,Vivekananda Street,Gandhi Nagar, Saligramam, Chennai.",2/20/2025,Project Manager,Ms.Encylatra,Post Graduate,HLUPK4605R,591717794093,Single,S.Karunanithi ,Father,9943116013,"Anchoring, Communication related works, Planning and execution ",Oratorical skills,Yes
7/22/2024 19:25:28,S.S.Sandilyavasan,8438894041,sssandy0111@gmail.com,1-Nov-2004,B+,Male,B.Srinivasan,Working Professional,J.Saraswathi,Homemaker,"1, Vellai Illam, Near Ramakrishna Matric. Hr. Sec. School, pavunjur road, cheyyur post and taluk, chengalpet district -603302","December 11, 2023",Editor,Alfred,Higher Secondary,Nil,483334841196,Single,Srinivasan,Father,8438894041,"Editing, designing and research",Editing,Yes
7/23/2024 13:30:21,Saadurya K V,9025146944,saadumukil1426@gmail.com,14-Jun-1999,O+ve,Female,Vajjravel V,Working Professional,Kasthuri P,Working Professional,"Flat no.3, Kamaraj Nagar west, Reddiyar thottam, Uthangarai T.k, Krishnagiri dist, Tamilnadu - 635207.","April 8, 2024",Client Successor,Encilatra,Graduate,JDSPS2074G,330810839312,Single,Kasthuri,Mother,9751199771,"Management, Networking, Creation.","Networking, and I like to explore the things I'm not aware of in Business and corporate world.",Yes
9/26/2024 23:50:51,Saktheeshwar.j,9884024206,jsaktheeshwar@gmail.com,2-Jun-2025,O positive,male,Jayakanthan.p,Working Professional,Tamil celvi.c,Homemaker,7/C1 BAJANAI KOIL 2nd STREET VILLIVAKKAM Villivakkam Tiruvallur Tamil Nadu 600049,"September 2, 2024",Video editor,Sanjay,Diploma,-,531619066361,Single,Jayakanthan.p,Anish +917305677563,9884024206,-,Vfx,Yes
7/27/2024 13:38:17,Sam,8610790132,Samson41461@gmail.com,16-Aug-1998,B positive ,Male,Victor,Self Employed,Glory,Homemaker,No :14 Xavier street Teynampet Chennai -60006,"November 1, 2023",Creative head,Alfred,Graduate,CIHPV5697K,4618 5827 6562,Single,kennet,Enemy,9003073299,"Directing, analysing and creating content",Interesting scripts and develop the quality of the content,Yes
7/23/2024 17:17:38,Senthil Nathan A,9500887201,asenthilnathan68@gmail.com,6-Sep-2001,B+ve,Male,Arunachalam R,Business,Lakshmi Devi A,Homemaker,"No.40, T.K. Nambi Street, Kanchipuram - 631502","February 1, 2024",Content Writer ,Deepthi,Graduate,EKKPA5915A,386930365419,Single,Arunachalam R,Father ,9444894118,"Fitness, Self Development, Interpersonal Relationship",Influencer(Personal Branding),Yes
7/27/2024 13:30:04,Sharon Michael,=7358747162,michaelsharon7621@gmail.com,21-Sep-2000,B+,Male,Kabilan,Working Professional,Hemalin ,Homemaker,"6th street, Porur gardens Phase 1, chennai 600095","May 15, 2024",content writer,Deepthi,Graduate,kzdps7142p,974444352033,Single,Hemalin,Mother ,9444293380,"content writing, story building, Process building ",dynamic and adaptive story telling ,Yes
5/6/2025 15:34:17,Sharon Sahana ,8248462798,sharonsahana181@gmail.com,18-Jan-2002,B+,Female ,Karlmarx S ,Working Professional,Jayakanthi Prema ,Homemaker,"74/43, S1, Sharan crystals apartment, sastri street, venkateswara nagar, kolathur, chennai 99 ",3/19/2025,Business development executive ,Kennet Alphy Lamby,Post Graduate,RRDPS7721B,6651 1128 8539,Single,Hoshin ,Sister ,9150827116 / 9489626535,"Social media marketing, sales and entrepreneurship ",Sales ,Yes
8/7/2025 17:04:22,Sivakumar Elumalai ,638097472,sivaelumalai0703@gmail.com,7-Mar-2003,A+,Male,Elumalai ,Self Employed,Santhi,Homemaker,"292,meenavar street, Radhanpuram ,thandarampattu, thiruvannamalai,606 707.",3/18/2025,Editor,Goat media ,Diploma,AGIPE8959J,862016935572,Single,9843696508,Sister,9843696508,"Editing 
Team handling
Ai",Editing team lead,Yes
8/7/2025 17:08:32,Surya.G,7305185374,suryasurya18049@gmail.com,21-Apr-2002,O+ve,Male,Ganesan.R,Self Employed,Veerasumathi.G,Homemaker,"Kumarnagar, Samundipuram Road, Arasu medical opposite, Tiruppur-641603",8/1/2024,Executive Video Editor,Ency,Graduate,PXZPS2679C,210191916555,Single,Ganesan,Father,9842808465,"Video Editing, AI, Business",finanical related skill,Yes
8/9/2025 10:50:15,Udhay Raj.G,9361083440,udhayraj0707@gmail.com,7-Feb-2002,B+,Male,Ganesan.K,Self Employed,Pushpa.G,Homemaker,"Dr.Kalingar street, Anna Nagar, Kallakurichi,606202.",11/12/2024,Editor ,Sanjay ,Graduate,AQMPU6205M,226340707773,Single,9361083440,Father,9442899044,"Playing cricket, writing stories & all of others",AI ,Yes
5/6/2025 13:05:18,V.Jeeva,9994852173,jkjeevajeevajk@gmail.com,27-Mar-2003,b+,male,valu,Working Professional,latha,Homemaker,"no 24, 1st thirukumaran st, salavanpati, vellore.",3/27/2003,editor,team leader,Graduate,CQQPJ6904A,557750028087,Single,krishna,brother,9952144645,"diractor
camera man
writer
",editing,Yes
9/25/2024 12:32:19,VENKATESH GOPI P,9789749737,venkateshgopi252002@gmail.com,2-May-2002,O+,MALE,PATTU P,Working Professional,KASTHURI P,Homemaker,"UDAIYAMPULI, TIRUNELVELI dist - 627602","September 2, 2024",VIDEO EDITOR,SANJAY,Graduate,FVHPP0392F,248330252360,Single,PATTU ,FATHER,9789231922,"1 - EDITING
2 - GRAPHIC DESIGNING
3 - 3D ANIMATION",VFX COMPOSITING,Yes
3/18/2025 17:41:50,Yadhu Krishnan P,7010963043,yadhukrishnan.pramod@gmail.com,14-May-1997,O+ve,Male,Pramod,Business,Usha,Homemaker,"Shree Saraswati Nagar, Begepalli, Hosur",1/20/2025,Content Creation Team,Deepthi,Graduate,ANFPY6376F,862545168440,Single,Pramod,Father,9865473832,Content writing,Copy Writing,Yes
7/23/2024 17:15:13,Yuvashree,09791773868,yuvashree.mani@gmail.com,4-May-1999,A+,Female,R. Ragavendraa Mani,Business,R.M. Shanmuga Priya,Homemaker,"No. 885, soundarya colony, D sector, 11th street, Anna nagar west extension, Chennai- 600101.","April 8, 2024",Content writer ,Deepthi ,Post Graduate,BATPY3176R,568460704675,Single,Ragavendraa Mani,Father,9840037315,"Novel reading, Cooking, writing ",Writing ,Yes`;

type ActiveStaffRow = {
  name: string;
  team: string;
};

type StaffDetailsRow = Record<string, string>;

const TEAM_ALIAS_MAP: Record<string, string> = {
  "core team": "Core Team",
  sentinels: "Sentinals",
  sentinals: "Sentinals",
  operations: "Operations",
  alpha: "Alpha",
  delegates: "Delegates",
  mastermind: "Mastermind",
  "business developement": "Business Development",
  "business development": "Business Development",
  designing: "Designing",
  admin: "Admin",
  finance: "Finance",
  smm: "Social Media Marketing",
  "social media marketing": "Social Media Marketing",
  videography: "Videography",
  rd: "R&D",
};

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

const normalizeName = (value: string) =>
  value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim();

const sanitizeString = (value?: string | null) =>
  value ? value.replace(/\s+/g, " ").trim() : "";

const sanitizePhone = (value?: string | null) =>
  sanitizeString(value).replace(/[^0-9+]/g, "");

const sanitizeEmail = (value?: string | null) => {
  const email = sanitizeString(value).toLowerCase();
  if (!email || !email.includes("@")) {
    return "";
  }
  return email;
};

const parseDate = (value?: string | null) => {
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

async function main() {
  console.log("🌱 Starting staff data seeding...");

  const activeStaff = parse(ACTIVE_STAFF_CSV, {
    columns: ["name", "team"],
    skip_empty_lines: true,
    trim: true,
  }) as ActiveStaffRow[];

  const staffDetails = parse(STAFF_DETAILS_CSV, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
  }) as StaffDetailsRow[];

  type IndexedDetail = {
    index: number;
    row: StaffDetailsRow;
    normalizedName: string;
    tokens: string[];
  };

  const FALLBACK_STAFF_PLACEHOLDERS: Array<{
    name: string;
    email?: string;
    phone?: string;
    joinDate?: string;
    interests?: string;
  }> = [
    { name: "Kennet alphy", email: "kennet.alphy@placeholder.goat" },
    { name: "Alfred Joshua", email: "alfred.joshua@placeholder.goat" },
    { name: "Sanjay", email: "sanjay@placeholder.goat" },
    { name: "Mathi", email: "mathi@placeholder.goat" },
    { name: "Ignatius", email: "ignatius@placeholder.goat" },
    { name: "Guru", email: "guru@placeholder.goat" },
    { name: "Teressa", email: "teressa@placeholder.goat" },
    { name: "Narayanan", email: "narayanan@placeholder.goat" },
    { name: "Dev", email: "dev@placeholder.goat" },
    { name: "Vinoth", email: "vinoth@placeholder.goat" },
    { name: "Arjun  S", email: "arjun.s@placeholder.goat" },
    { name: "Ganesh", email: "ganesh@placeholder.goat" },
    {
      name: "Praveen Videographer",
      email: "praveen.videographer@placeholder.goat",
    },
    { name: "Dharshan", email: "dharshan@placeholder.goat" },
    { name: "Arjun R", email: "arjun.r@placeholder.goat" },
    { name: "Leroy", email: "leroy@placeholder.goat" },
  ];

  const tokenize = (value: string) =>
    value
      .split(" ")
      .map((token) => token.trim())
      .filter((token) => token.length >= 3);

  const baseIndexedDetails: IndexedDetail[] = staffDetails
    .map((row, index) => {
      const normalizedName = normalizeName(row["Full Name"] ?? "");
      return {
        index,
        row,
        normalizedName,
        tokens: tokenize(normalizedName),
      };
    })
    .filter((detail) => detail.normalizedName.length > 0);

  const fallbackIndexedDetails: IndexedDetail[] =
    FALLBACK_STAFF_PLACEHOLDERS.map((placeholder, idx) => {
      const normalizedName = normalizeName(placeholder.name);
      const row: StaffDetailsRow = {
        "Full Name": placeholder.name,
        "Email Address": placeholder.email ?? "",
        "Phone Number ": placeholder.phone ?? "",
        "Date of Joining ": placeholder.joinDate ?? "",
        "Mention 3 areas of interest": placeholder.interests ?? "",
      };
      return {
        index: staffDetails.length + idx,
        row,
        normalizedName,
        tokens: tokenize(normalizedName),
      };
    });

  const indexedDetails: IndexedDetail[] = [
    ...baseIndexedDetails,
    ...fallbackIndexedDetails,
  ];

  const detailLookup = new Map(
    indexedDetails.map((detail) => [detail.normalizedName, detail])
  );
  const usedDetailIndexes = new Set<number>();

  const levenshteinDistance = (a: string, b: string) => {
    if (a === b) return 0;
    const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j += 1) {
      matrix[0][j] = j;
    }
    for (let i = 1; i <= a.length; i += 1) {
      for (let j = 1; j <= b.length; j += 1) {
        if (a[i - 1] === b[j - 1]) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] =
            Math.min(
              matrix[i - 1][j], // deletion
              matrix[i][j - 1], // insertion
              matrix[i - 1][j - 1] // substitution
            ) + 1;
        }
      }
    }
    return matrix[a.length][b.length];
  };

  const computeNameSimilarity = (
    activeNormalized: string,
    activeTokens: string[],
    detail: IndexedDetail
  ) => {
    if (detail.normalizedName === activeNormalized) {
      return 1;
    }

    const detailTokens = detail.tokens;
    if (detailTokens.length === 0) {
      return 0;
    }

    const commonTokens = activeTokens.filter((token) =>
      detailTokens.some(
        (detailToken) =>
          detailToken.startsWith(token) || token.startsWith(detailToken)
      )
    );

    const tokenScore =
      commonTokens.length / Math.max(activeTokens.length, detailTokens.length);

    let score = 0;

    if (tokenScore > 0) {
      score = Math.max(tokenScore, commonTokens.length / activeTokens.length);
    }

    if (
      detail.normalizedName.includes(activeNormalized) ||
      activeNormalized.includes(detail.normalizedName)
    ) {
      const ratio =
        activeNormalized.length >= detail.normalizedName.length
          ? detail.normalizedName.length / activeNormalized.length
          : activeNormalized.length / detail.normalizedName.length;
      score = Math.max(score, ratio);
    }

    if (score < 0.75) {
      const distance = levenshteinDistance(
        activeNormalized,
        detail.normalizedName
      );
      const maxLength = Math.max(
        activeNormalized.length,
        detail.normalizedName.length
      );
      if (maxLength > 0) {
        const similarity = 1 - distance / maxLength;
        score = Math.max(score, similarity);
      }
    }

    return score;
  };

  const findBestDetailMatch = (activeName: string) => {
    const activeNormalized = normalizeName(activeName);
    const directMatch = detailLookup.get(activeNormalized);
    if (directMatch && !usedDetailIndexes.has(directMatch.index)) {
      return directMatch;
    }

    const activeTokens = tokenize(activeNormalized);
    if (activeTokens.length === 0) {
      return null;
    }

    let bestDetail: IndexedDetail | null = null;
    let bestScore = 0;

    for (const detail of indexedDetails) {
      if (usedDetailIndexes.has(detail.index)) {
        continue;
      }
      const score = computeNameSimilarity(
        activeNormalized,
        activeTokens,
        detail
      );
      if (score > bestScore) {
        bestScore = score;
        bestDetail = detail;
      }
    }

    if (bestDetail && bestScore >= 0.6) {
      return bestDetail;
    }

    return null;
  };

  // Seeds bypass the tenant extension, so scope everything to the org explicitly.
  const organizationId = await resolveSeedOrgId(prisma);

  const teams = await prisma.team.findMany({
    where: { organizationId },
    select: { id: true, name: true },
  });
  const teamIndex = new Map<string, { id: string; name: string }>();
  for (const team of teams) {
    teamIndex.set(normalizeName(team.name), team);
  }

  const createdUsers: string[] = [];
  const unmatchedStaff: string[] = [];
  const missingTeams: Set<string> = new Set();

  const fuzzyMatches: Array<{ active: string; detail: string }> = [];
  const placeholderMatches: Array<{ active: string; email: string }> = [];

  for (const [index, activeRow] of activeStaff.entries()) {
    const detail = findBestDetailMatch(activeRow.name);
    const detailRow = detail?.row ?? null;

    if (detail) {
      usedDetailIndexes.add(detail.index);
      if (detail.normalizedName !== normalizeName(activeRow.name)) {
        fuzzyMatches.push({
          active: activeRow.name,
          detail: detailRow?.["Full Name"] ?? "",
        });
      }
    } else {
      unmatchedStaff.push(activeRow.name);
    }

    const resolvedName =
      sanitizeString(detailRow?.["Full Name"]) || activeRow.name;

    const email =
      sanitizeEmail(detailRow?.["Email Address"]) ||
      `${slugify(activeRow.name)}+${index + 1}@placeholder.goat`;

    const phone = sanitizePhone(detailRow?.["Phone Number "] ?? "");
    const hireDate = parseDate(detailRow?.["Date of Joining "]);
    const areasOfInterestRaw = sanitizeString(
      detailRow?.["Mention 3 areas of interest"]
    );
    const skills =
      areasOfInterestRaw.length > 0
        ? areasOfInterestRaw
            .split(/[,/]+/)
            .map((item) => sanitizeString(item))
            .filter(Boolean)
        : [];

    if (!detail) {
      placeholderMatches.push({ active: activeRow.name, email });
    }

    const userData: Prisma.UserUncheckedCreateInput = {
      organizationId,
      email,
      name: resolvedName,
      phone: phone || null,
      hireDate: hireDate ?? null,
      role: UserRole.UNASSIGNED,
      position: null,
      isActive: true,
      skills,
    };

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        name: { set: userData.name ?? activeRow.name },
        phone: { set: userData.phone ?? null },
        hireDate: { set: userData.hireDate ?? null },
        role: { set: UserRole.UNASSIGNED },
        position: { set: null },
        skills: { set: skills },
        isActive: { set: true },
      },
      create: userData,
    });

    const teamAlias = TEAM_ALIAS_MAP[normalizeName(activeRow.team)] ?? null;
    const resolvedTeamName = teamAlias ?? activeRow.team;
    const matchedTeam = teamIndex.get(normalizeName(resolvedTeamName)) ?? null;

    if (!matchedTeam) {
      missingTeams.add(resolvedTeamName);
    } else {
      await prisma.teamMembership.upsert({
        where: {
          userId_teamId: { userId: user.id, teamId: matchedTeam.id },
        },
        update: {
          role: { set: "member" },
        },
        create: {
          userId: user.id,
          teamId: matchedTeam.id,
          role: "member",
        },
      });
    }

    createdUsers.push(user.email);
  }

  if (fuzzyMatches.length > 0) {
    console.log(
      "ℹ️ Fuzzy matched staff:",
      fuzzyMatches
        .map(
          (match) =>
            `${match.active} → ${sanitizeString(match.detail) || "N/A"}`
        )
        .join("; ")
    );
  }

  if (placeholderMatches.length > 0) {
    console.log(
      "ℹ️ Staff seeded with placeholder details:",
      placeholderMatches
        .map((entry) => `${entry.active} → ${entry.email}`)
        .join("; ")
    );
  }

  if (unmatchedStaff.length > 0) {
    console.warn(
      "⚠️ Staff without detailed records:",
      unmatchedStaff.join(", ")
    );
  }

  if (missingTeams.size > 0) {
    console.warn(
      "⚠️ Teams missing in database for staff seed:",
      Array.from(missingTeams).join(", ")
    );
  }

  console.log(`✅ Seeded or updated ${createdUsers.length} staff profiles.`);
}

main()
  .catch((error) => {
    console.error("❌ Staff seeding failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
