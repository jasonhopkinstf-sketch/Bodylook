// Sorts BodyParts3D part names into display layers and rig segments.
// Layers: skin, muscles, skeleton, organs, heart, lungs, vessels, brain.

const has = (n, re) => re.test(n);

export function layerOf(name) {
  const n = name.toLowerCase();
  if (has(n, /hairs|eyebrows|gingiva/)) return null; // left out of the model
  if (n === 'skin' || n === 'ear') return 'skin';
  if (has(n, /wall of heart|mitral|tricuspid|pulmonary valve|papillary|coronary|cardiac vein|anterior cardiac veins|veins of left ventricle/)) return 'heart';
  if (has(n, /lobe of (left |right )?lung|lung|trachea|bronchus|thyroid cartilage/)) return 'lungs';
  if (has(n, /aorta|artery|arteries|vena cava|vein|jugular/)) return 'vessels';
  if (has(n, /gyr|lobule|occipital lobe|cerebell|thalamus|hippocamp|amygdala|putamen|caudate|pallidus|corpus callosum|fornix|commissure|ventricle|pons|medulla|midbrain|colliculus|geniculate|peduncle|aqueduct|spinal cord|optic|pineal|pituitary|hypothalamus|mammillary|habenula|tuber cinereum|insula|septum pellucidum|lamina terminalis|stria |choroid plexus|internal capsule|white matter|interpeduncular|interventricular foramen/)) return 'brain';
  if (has(n, /liver|stomach|esophagus|duodenum|jejunum|ileum|colon|rectum|appendix|taenia|pancrea|gallbladder|spleen|kidney|ureter|urinary bladder|urethra|adrenal|thymus|prostate|testis|epididymis|deferent duct|seminal vesicle|penis|eyeball/)) return 'organs';
  if (has(n, /\b(vertebra|rib|costal cartilage|body of sternum|manubrium|xiphoid process|femur|tibia|fibula|patella|hip bone|sacrum|coccyx|humerus|radius|ulna|scapula|clavicle|scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal bone|metatarsal bone|phalanx|calcaneus|talus|navicular bone|cuboid bone|cuneiform bone|sesamoid bone|frontal bone|occipital bone|parietal bone|temporal bone|sphenoid bone|ethmoid|maxilla|mandible|zygomatic bone|nasal bone|lacrimal bone|palatine bone|vomer|nasal concha|hyoid bone|tooth|intervertebral disk|atlas|axis|set of nasal cartilages)$/) || has(n, /^(intervertebral disk|distal phalanx|middle phalanx|proximal phalanx|navicular bone|sesamoid bone)/)) return 'skeleton';
  return 'muscles';
}

// Rigid segment for a bone or organ part. side: 'L' or 'R' (from the name, or from x when the name has none).
export function rigidSegment(name, layer, side) {
  const n = name.toLowerCase();
  const S = side;
  if (layer === 'skeleton') {
    if (has(n, /femur/)) return 'thigh' + S;
    if (has(n, /tibia|fibula|patella/)) return 'shin' + S;
    if (has(n, /calcaneus|talus|navicular|cuboid|cuneiform|metatarsal|toe|sesamoid bone of .* foot/)) return 'foot' + S;
    if (has(n, /humerus/)) return 'upperarm' + S;
    if (has(n, /radius|ulna/)) return 'forearm' + S;
    if (has(n, /scaphoid|lunate|triquetral|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal|finger|thumb/)) return 'hand' + S;
    if (has(n, /hip bone|sacrum|coccyx|fifth lumbar vertebra|intervertebral disk of fifth lumbar/)) return 'pelvis';
    if (has(n, /lumbar/)) return 'spine';
    if (has(n, /cervical|axis|atlas|hyoid|thyroid/)) return 'neck';
    if (has(n, /bone|mandible|maxilla|tooth|vomer|concha|nasal|sphenoid|ethmoid/) && !has(n, /hip bone|navicular/)) return 'head';
    return 'chest'; // thoracic vertebrae, ribs, sternum, scapula, clavicle
  }
  if (layer === 'heart' || layer === 'lungs') return has(n, /thyroid cartilage/) ? 'neck' : 'chest';
  if (layer === 'brain') return has(n, /spinal cord/) ? 'neck' : 'head';
  if (layer === 'organs') {
    if (has(n, /eyeball/)) return 'head';
    if (has(n, /thymus|esophagus/)) return 'chest';
    if (has(n, /rectum|urinary bladder|urethra|prostate|testis|epididymis|deferent|seminal|penis/)) return 'pelvis';
    return 'spine';
  }
  return null; // soft tissue: weighted by distance
}

export function sideOf(name, cx) {
  const n = name.toLowerCase();
  if (/\bleft\b/.test(n)) return 'L';
  if (/\bright\b/.test(n)) return 'R';
  return cx < 0 ? 'R' : 'L'; // patient's right is on -x in BodyParts3D
}

// Colour per part (r,g,b 0-255)
export function colourOf(name, layer) {
  const n = name.toLowerCase();
  if (layer === 'skeleton') return has(n, /tooth/) ? [245, 242, 230] : has(n, /cartilage|disk/) ? [190, 215, 220] : [232, 220, 196];
  if (layer === 'muscles') return has(n, /tendon|ligament|retinaculum|membrane|aponeurosis|linea alba|tract|tendinous/) ? [225, 215, 190] : [170, 45, 45];
  if (layer === 'skin') return [226, 180, 150];
  if (layer === 'vessels') {
    if (has(n, /pulmonary artery/)) return [60, 90, 200];
    if (has(n, /pulmonary vein/)) return [210, 30, 40];
    return has(n, /vein|vena|jugular/) ? [60, 90, 200] : [210, 30, 40];
  }
  if (layer === 'heart') return has(n, /valve/) ? [240, 220, 200] : has(n, /vein|sinus/) ? [70, 100, 210] : has(n, /artery|arteries/) ? [220, 40, 40] : [185, 60, 65];
  if (layer === 'lungs') return has(n, /trachea|bronchus|cartilage/) ? [215, 200, 190] : [230, 150, 160];
  if (layer === 'brain') return has(n, /ventricle|aqueduct|canal|foramen/) ? [120, 170, 230] : has(n, /white matter|corpus callosum|capsule|commissure|fornix|optic/) ? [240, 230, 220] : [220, 170, 170];
  if (layer === 'organs') {
    if (has(n, /liver/)) return [130, 40, 35];
    if (has(n, /spleen/)) return [110, 40, 80];
    if (has(n, /kidney|adrenal/)) return [140, 50, 45];
    if (has(n, /gallbladder/)) return [70, 130, 60];
    if (has(n, /stomach|esophagus|duodenum/)) return [220, 140, 140];
    if (has(n, /jejunum|ileum|colon|rectum|appendix|taenia/)) return [215, 160, 130];
    if (has(n, /pancrea/)) return [230, 190, 120];
    if (has(n, /eyeball/)) return [245, 245, 245];
    if (has(n, /bladder|ureter|urethra/)) return [225, 200, 120];
    return [200, 150, 150];
  }
  return [200, 200, 200];
}
