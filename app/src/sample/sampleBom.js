// Sample bill of materials for a fictional procedure-kit maker ("Sample Kit Co").
// Suppliers and part descriptions are real public catalogue items so the demo runs against
// real FDA recall data. The company, kit names, part numbers and Jira keys are made up.
export const SAMPLE_BOM_NAME = 'Sample Kit Co - kit bill of materials';

export const SAMPLE_BOM_CSV = `our_product,our_product_code,jira_key,part_number,part_description,supplier,supplier_aliases,supplier_part_number,k_number,component_product_code
Laparoscopic cholecystectomy pack,,,SKC-1001,AirSeal 5 mm access port and obturator,CONMED,ConMed Corporation,,,HIF
Laparoscopic cholecystectomy pack,,,SKC-1002,Veress insufflation needle 120 mm,Medtronic,Covidien,,,
Laparoscopic cholecystectomy pack,,,SKC-1003,Laparotomy sponge 18 x 18 in,Cardinal Health,,,,
Laparoscopic cholecystectomy pack,,,SKC-1004,Electrosurgical pencil with holster,Medline,,,,
Total knee pack,,,SKC-2001,Bone cement mixing bowl and spatula,Zimmer Biomet,Zimmer Inc;Biomet,,,JDZ
Total knee pack,,,SKC-2002,Antimicrobial incise drape,3M,Solventum,,,
Total knee pack,,,SKC-2003,Pulsed lavage irrigation system,Stryker,,,,
Cardiac cath pack,,,SKC-3001,Namic angiographic manifold,Medline,Namic,,,DTL
Cardiac cath pack,,,SKC-3002,Pressure monitoring line 48 in,Merit Medical,,,,
Cardiac cath pack,,,SKC-3003,Radial introducer sheath 6 Fr,Terumo,,,,
Foley catheter tray,,,SKC-4001,Silastic Foley catheter 16 Fr 5 cc balloon,BD,,,,EZL
Foley catheter tray,,,SKC-4002,Sterile lubricating jelly 5 g,Medline,,,,
Nerve block tray,,,SKC-5001,Mastisol liquid adhesive vial,Ferndale Laboratories,,0523-48,,KGX
Nerve block tray,,,SKC-5002,Spinal needle 22 G Quincke,BD,,,,
Nerve block tray,,,SKC-5003,Transparent film dressing,3M,Solventum,,,
Nerve block tray,,,SKC-5004,Webcol alcohol prep pad large,Cardinal Health,,,,
Infusion start kit,,,SKC-6001,Alaris pump infusion set,BD,CareFusion;BD Switzerland,,,FPA
Infusion start kit,,,SKC-6002,IV administration set with check valve,B. Braun,B Braun Medical,,,FPA
Infusion start kit,,,SKC-6003,Needle-free connector,ICU Medical,,,,
Infusion start kit,,,SKC-6004,ChloraPrep Clear 1 mL applicator,BD,,,,
Gravity IV administration set,FPA,,SKC-7001,Roller clamp,Qosina,,,,
Gravity IV administration set,FPA,,SKC-7002,Drip chamber with 15 micron filter,Qosina,,,,
`;
