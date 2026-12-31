import * as THREE from '../vendor/three/three.module.min.js';

// Only opaque, stationary boxes with shared geometry and material are grouped.
// Detached collision meshes retain their world matrices for raycasting.
export function batchStaticBoxes(group,geometry,animated){
  const batches=new Map();
  group.updateMatrixWorld(true);
  for(const mesh of group.children){
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.geometry!==geometry||mesh.children.length||Array.isArray(mesh.material)||mesh.material.transparent||animated.has(mesh)||!mesh.visible||mesh.scale.x*mesh.scale.y*mesh.scale.z<=0)continue;
    const key=mesh.material.uuid;
    if(!batches.has(key))batches.set(key,[]);
    batches.get(key).push(mesh);
  }
  for(const meshes of batches.values()){
    if(meshes.length<2)continue;
    const batch=new THREE.InstancedMesh(geometry,meshes[0].material,meshes.length);
    meshes.forEach((mesh,i)=>{
      mesh.updateMatrix();
      batch.setMatrixAt(i,mesh.matrix);
      group.remove(mesh);
    });
    batch.computeBoundingSphere();
    group.add(batch);
  }
}

// City chunks are placed in world coordinates and never move. The renderer
// can reuse their static transforms while smoke and pickups remain live.
export function freezeStaticChunk(group,animated){
  group.updateMatrixWorld(true);
  group.matrixAutoUpdate=false;
  group.matrixWorldAutoUpdate=false;
  // Chunk coordinates are fixed in world space. Only the explicitly animated
  // roots change after generation. Collected supplies are detached at runtime.
  const moving=[...animated];
  group.updateMatrixWorld=function(force){
    for(const child of moving){
      if(child.parent===this)child.updateMatrixWorld(force);
    }
  };
  for(const object of group.children){
    if(object.isMesh&&!object.children.length&&!animated.has(object)){
      object.matrixAutoUpdate=false;
      object.matrixWorldAutoUpdate=false;
    }
  }
}

// A soldier's joints animate independently, but pieces attached to the same
// joint share its transform. Keep the original meshes as invisible hitboxes
// and draw repeated geometry with a single instanced mesh per material.
export function batchRigidParts(root){
  const joints=[];
  root.traverse(object=>{if(object.isGroup)joints.push(object)});
  const batches=[];
  for(const joint of joints){
    const groups=new Map();
    for(const mesh of joint.children){
      if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.visible||mesh.children.length||Array.isArray(mesh.material)||mesh.material.transparent||mesh.scale.x*mesh.scale.y*mesh.scale.z<=0)continue;
      const key=mesh.geometry.uuid+':'+mesh.material.uuid;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(mesh);
    }
    for(const meshes of groups.values()){
      if(meshes.length<2)continue;
      const batch=new THREE.InstancedMesh(meshes[0].geometry,meshes[0].material,meshes.length);
      meshes.forEach((mesh,index)=>{
        mesh.updateMatrix();
        batch.setMatrixAt(index,mesh.matrix);
        mesh.matrixAutoUpdate=false;
        mesh.visible=false;
        mesh.userData.batchedHitbox=true;
      });
      batch.computeBoundingSphere();
      batch.matrixAutoUpdate=false;
      batch.userData.rigidBatch=true;
      joint.add(batch);
      batches.push(batch);
    }
  }
  return batches;
}

export function disposeRigidBatches(root){
  root.traverse(object=>{if(object.isInstancedMesh&&object.userData.rigidBatch)object.dispose()});
}

// The first-person weapon has many unique geometries, so instancing is not
// useful there. Merge opaque geometry within each rigid parent and material;
// vertex positions, normals and texture coordinates are preserved.
export function mergeWeaponParts(root){
  const parents=[];
  root.traverse(object=>{if(object.isGroup)parents.push(object)});
  const removed=new Set();
  for(const parent of parents){
    const groups=new Map();
    for(const mesh of parent.children){
      if(!mesh.isMesh||mesh.isInstancedMesh||!mesh.visible||mesh.children.length||Array.isArray(mesh.material)||mesh.material.transparent||mesh.scale.x*mesh.scale.y*mesh.scale.z<=0)continue;
      const geometry=mesh.geometry,attributes=geometry.attributes;
      if(!attributes.position||!attributes.normal||!attributes.uv||Object.keys(attributes).some(key=>!['position','normal','uv'].includes(key)))continue;
      const key=mesh.material.uuid;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(mesh);
    }
    for(const meshes of groups.values()){
      if(meshes.length<2)continue;
      let vertices=0,indices=0;
      for(const mesh of meshes){vertices+=mesh.geometry.attributes.position.count;indices+=mesh.geometry.index?.count||mesh.geometry.attributes.position.count}
      const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3),uvs=new Float32Array(vertices*2);
      const elements=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
      let vertexOffset=0,indexOffset=0;
      for(const mesh of meshes){
        mesh.updateMatrix();
        const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrix),count=geometry.attributes.position.count;
        positions.set(geometry.attributes.position.array,vertexOffset*3);
        normals.set(geometry.attributes.normal.array,vertexOffset*3);
        uvs.set(geometry.attributes.uv.array,vertexOffset*2);
        const index=geometry.index;
        for(let i=0;i<(index?.count||count);i++)elements[indexOffset++]=vertexOffset+(index?index.getX(i):i);
        vertexOffset+=count;
        geometry.dispose();
        removed.add(mesh.geometry);parent.remove(mesh);
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
      geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
      geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
      geometry.setIndex(new THREE.BufferAttribute(elements,1));
      geometry.computeBoundingSphere();
      parent.add(new THREE.Mesh(geometry,meshes[0].material));
    }
  }
  root.traverse(object=>{if(object.isMesh)removed.delete(object.geometry)});
  for(const geometry of removed)geometry.dispose();
}
