import lake from '../assets/lake.webp';
import portrait from '../assets/lake-portrait.webp';
import panorama from '../assets/lake-panorama.webp';

// All distances in the simulation are in units of one stack of firewood.
// The outlines below locate the wood and stone silhouettes in each plate.
const wide = {
  src: lake,
  w: 1672,
  h: 941,
  x: 836,
  y: 630,
  unit: 574,
  water: 426,
  cabin: 1402,
  near: 'M588 625 Q579 559 614 529 L630 520 693 532 773 552 834 570 893 586 966 605 1054 622 1091 627 Q1149 662 1074 729 L1000 716 920 689 841 664 761 648 672 636Z',
  far: 'M531 707 Q524 670 570 654 L643 633 610 609 644 570 774 554 854 538 930 527 1039 505 Q1069 560 1060 600 L960 623 864 669 797 697 652 738 597 757 Q540 757 531 707Z',
  stones:
    'M0 580 L455 649 512 743 551 736 591 752 645 789 666 771 711 746 768 736 816 737 864 746 908 777 931 750 984 733 1044 727 1085 724 1163 681 1300 620 1672 560 V941 H0 Z',
};
const tall = {
  src: portrait,
  w: 992,
  h: 1586,
  x: 497,
  y: 996,
  unit: 529,
  water: 747,
  cabin: 803,
  near: 'M286 991 Q276 934 307 904 L328 894 379 906 460 928 517 943 602 961 695 983 744 992 Q804 1043 723 1089 L639 1071 566 1048 495 1029 414 1012 335 998Z',
  far: 'M236 1061 Q234 1029 267 1018 L331 1000 320 948 460 930 515 916 597 900 690 875 Q717 909 714 969 L601 998 510 1035 483 1058 348 1094 302 1111 Q244 1114 236 1061Z',
  stones:
    'M0 1009 L167 1043 210 1104 247 1100 304 1116 338 1142 370 1124 415 1104 469 1097 521 1102 562 1127 576 1108 628 1087 681 1080 713 1088 756 1077 799 1039 992 968 V1586 H0 Z',
};

const panoramic = {
  src: panorama,
  w: 2172,
  h: 724,
  x: 1078,
  y: 485,
  unit: 450,
  water: 327,
  cabin: 1525,
  near: 'M890 480 Q884 432 910 405 L927 397 975 409 1032 426 1093 444 1149 459 1214 471 1290 483 Q1325 523 1261 562 L1217 552 1145 536 1078 513 1023 500 951 488Z',
  far: 'M850 544 Q843 515 880 501 L950 488 946 434 1033 427 1106 415 1178 403 1244 386 Q1266 428 1261 461 L1178 482 1107 518 1046 543 941 574 893 582 Q852 581 850 544Z',
  stones:
    'M0 441 L772 507 822 571 859 569 890 578 936 607 952 590 985 576 1035 565 1072 566 1111 577 1134 600 1164 578 1199 567 1241 559 1272 564 1304 545 1394 492 2172 430 V724 H0 Z',
};

export function landscape(width, height) {
  if (width / height > 2.03) return panoramic;
  return width / height < 0.97 ? tall : wide;
}

export function frame(plate, width, height) {
  const scale = Math.max(width / plate.w, height / plate.h);
  const w = scale * plate.w;
  const h = scale * plate.h;
  const left = (width - w) / 2;
  const focus = 0.665 * height - plate.y * scale;
  // Keep the crescent clear of the top edge on a 32:9 monitor.
  const top = Math.max(
    height - h,
    Math.min(0, plate === panoramic && width / height < 3.65 ? Math.max(-0.055 * h, focus) : focus),
  );
  return {
    w,
    h,
    left,
    top,
    unit: plate.unit * scale,
    x: left + plate.x * scale,
    y: top + plate.y * scale,
  };
}

export function depthMask(plate) {
  // Red and green stop the back and middle flames at different depths.
  const mask = document.createElement('canvas');
  mask.width = plate.w;
  mask.height = plate.h;
  const ctx = mask.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.globalCompositeOperation = 'lighter';
  for (const [outline, color] of [
    [plate.near, 'red'],
    [plate.far, 'lime'],
    [plate.stones, 'blue'],
  ]) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(outline));
  }
  return mask;
}
